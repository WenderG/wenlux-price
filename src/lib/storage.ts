/**
 * Proteção contra perda de dados no navegador.
 * Sem "armazenamento persistente", o navegador pode apagar o IndexedDB quando faltar espaço.
 */

const LAST_BACKUP_KEY = 'wenlux:lastBackupAt'
/** Depois de quantos dias sem backup o Dashboard passa a avisar. */
export const BACKUP_REMINDER_DAYS = 30

export function getLastBackupAt(): Date | null {
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_KEY)
    if (!raw) return null
    const date = new Date(raw)
    return Number.isNaN(date.getTime()) ? null : date
  } catch {
    return null
  }
}

export function markBackupDone(date: Date = new Date()): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, date.toISOString())
  } catch {
    /* armazenamento bloqueado: o lembrete apenas não será atualizado */
  }
}

export function daysSince(date: Date, now: Date = new Date()): number {
  return Math.floor((now.getTime() - date.getTime()) / 86_400_000)
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export interface StorageInfo {
  persisted: boolean | null
  usage: number | null
  quota: number | null
}

export async function getStorageInfo(): Promise<StorageInfo> {
  try {
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null
    const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null
    return { persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null }
  } catch {
    return { persisted: null, usage: null, quota: null }
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}
