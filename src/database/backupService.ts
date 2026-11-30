/** Liga o formato de backup (src/lib/backup.ts) ao banco IndexedDB. */
import { db } from './db'
import { localDate } from '../lib/format'
import {
  BackupError, createBackupPayload, sanitizeTables, serializeBackup, TABLES, type BackupTables,
} from '../lib/backup'

export async function readAllTables(): Promise<BackupTables> {
  // Uma única transação de leitura garante um retrato consistente entre as tabelas.
  return db.transaction('r', db.tables, async () => {
    const entries = await Promise.all(TABLES.map(async (name) => [name, await db.table(name).toArray()] as const))
    return Object.fromEntries(entries) as unknown as BackupTables
  })
}

export interface BackupFile {
  content: string
  filename: string
  counts: Record<string, number>
  /** Se não for null, o backup foi gerado mas o restaurador recusaria algum registro. */
  restorableProblem: string | null
}

export async function buildBackupFile(password?: string, kind: 'normal' | 'seguranca' = 'normal'): Promise<BackupFile> {
  const tables = await readAllTables()
  const payload = await createBackupPayload(tables, __APP_VERSION__)
  const content = await serializeBackup(payload, password)

  // Garante que ninguém guarde um backup que não consegue restaurar depois.
  let restorableProblem: string | null = null
  try {
    sanitizeTables(JSON.parse(JSON.stringify(tables)))
  } catch (error) {
    restorableProblem = error instanceof BackupError ? error.message : 'Falha ao validar o backup.'
  }

  const now = new Date()
  const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
  const prefix = kind === 'seguranca' ? 'wenlux-backup-antes-da-restauracao' : 'wenlux-backup'
  return {
    content,
    filename: `${prefix}-${localDate(now)}-${time}${password ? '-protegido' : ''}.json`,
    counts: payload.counts,
    restorableProblem,
  }
}

/** Substitui TODOS os dados, de forma atômica: se algo falhar, nada é alterado. */
export async function restoreTables(tables: BackupTables): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const name of TABLES) {
      const table = db.table(name)
      await table.clear()
      const rows = tables[name]
      if (rows.length > 0) await table.bulkAdd(rows)
    }
  })
}
