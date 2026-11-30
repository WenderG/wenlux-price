/**
 * Backup/restauração: formato, validação e criptografia.
 *
 * Princípios de segurança:
 *  - Um arquivo de backup é ENTRADA NÃO CONFIÁVEL: cada registro é validado contra
 *    um esquema (tipos, limites, enums, datas) e campos desconhecidos são descartados.
 *    Se qualquer registro for inválido, a restauração é recusada por inteiro —
 *    nunca se descartam dados financeiros em silêncio.
 *  - Integridade: backups sem criptografia carregam um SHA-256 do conteúdo;
 *    backups criptografados usam AES-256-GCM (autenticado) com chave derivada por PBKDF2.
 *  - Tamanho e custo do KDF são limitados para evitar travar o navegador.
 */
import { isValidIsoDate } from './format.ts'

export const BACKUP_APP = 'WenLux Pricer'
export const BACKUP_FORMAT_VERSION = 2
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024
export const KDF_ITERATIONS = 600_000
const KDF_MIN_ITERATIONS = 100_000
const KDF_MAX_ITERATIONS = 2_000_000
export const MIN_PASSWORD_LENGTH = 8

export const TABLES = [
  'equipment', 'services', 'expenses', 'budgets', 'transactions',
  'planningSettings', 'maintenance', 'marketReferences', 'planning',
] as const
export type TableName = (typeof TABLES)[number]
export type BackupTables = Record<TableName, Record<string, unknown>[]>

/** Tabelas que o backup precisa conter (a `planning` legada é opcional). */
const REQUIRED_TABLES = TABLES.filter((name) => name !== 'planning')

export type BackupErrorCode = 'INVALID' | 'PASSWORD_REQUIRED' | 'WRONG_PASSWORD' | 'TOO_LARGE' | 'CORRUPT'

export class BackupError extends Error {
  code: BackupErrorCode
  constructor(message: string, code: BackupErrorCode = 'INVALID') {
    super(message)
    this.name = 'BackupError'
    this.code = code
  }
}

/* ───────────────────────── Esquema ───────────────────────── */

const MAX_MONEY = 1e12
/** Limite de horas/meses de sanidade: bem acima do que as telas aceitam, só para barrar lixo. */
const MAX_COUNT = 1_000_000
const NOTE = 100_000 // texto livre (observações): limite largo; o tamanho total do arquivo já é limitado
const LEVELS = ['low', 'medium', 'high'] as const

type Field =
  | { kind: 'text'; max: number; optional?: boolean; allowEmpty?: boolean }
  | { kind: 'number'; min: number; max: number; optional?: boolean; int?: boolean }
  | { kind: 'enum'; values: readonly string[]; optional?: boolean }
  | { kind: 'date'; optional?: boolean }
  | { kind: 'list'; item: Schema; max: number; optional?: boolean }
type Schema = Record<string, Field>

const text = (max: number, o: { optional?: boolean; allowEmpty?: boolean } = {}): Field => ({ kind: 'text', max, ...o })
const money: Field = { kind: 'number', min: -MAX_MONEY, max: MAX_MONEY }
const hours = (optional = false): Field => ({ kind: 'number', min: 0, max: MAX_COUNT, optional })
const id = (optional = true): Field => ({ kind: 'number', min: 1, max: Number.MAX_SAFE_INTEGER, int: true, optional })
const oneOf = (values: readonly string[], optional = false): Field => ({ kind: 'enum', values, optional })
const date = (optional = false): Field => ({ kind: 'date', optional })

const SCHEMAS: Record<Exclude<TableName, 'planning'>, Schema> = {
  equipment: {
    id: id(), name: text(2000), category: text(1000),
    purchaseValue: money, purchaseDate: date(),
    usefulLifeMonths: { kind: 'number', min: 1, max: MAX_COUNT },
    residualValue: money,
    productiveHoursPerMonth: { kind: 'number', min: 0, max: MAX_COUNT, optional: true },
    notes: text(NOTE, { optional: true, allowEmpty: true }),
  },
  services: {
    id: id(), name: text(2000), description: text(NOTE, { optional: true, allowEmpty: true }),
    category: text(1000), estimatedHours: hours(),
    hourlyRate: { kind: 'number', min: -MAX_MONEY, max: MAX_MONEY, optional: true },
    complexityLevel: oneOf(LEVELS, true), specializationLevel: oneOf(LEVELS, true),
    responsibilityLevel: oneOf(LEVELS, true),
    equipmentUsage: {
      kind: 'list', max: 500, optional: true,
      item: { equipmentId: id(false), hours: hours() },
    },
    stages: {
      kind: 'list', max: 500, optional: true,
      item: {
        id: text(200), name: text(2000), hours: hours(),
        complexity: oneOf(LEVELS), specialization: oneOf(LEVELS), responsibility: oneOf(LEVELS),
      },
    },
  },
  expenses: {
    id: id(), description: text(NOTE), category: text(1000), amount: money,
    type: oneOf(['fixed', 'variable']), date: date(),
  },
  budgets: {
    id: id(), serviceId: id(), client: text(2000),
    description: text(NOTE, { allowEmpty: true }),
    estimatedCost: money, suggestedPrice: money,
    status: oneOf(['draft', 'sent', 'approved', 'rejected']), date: date(),
  },
  transactions: {
    id: id(), description: text(NOTE), amount: money, type: oneOf(['income', 'expense']),
    category: text(1000), date: date(), budgetId: id(),
  },
  planningSettings: {
    key: oneOf(['main']),
    monthlyRemuneration: money, minimumRemunerationReference: money,
    productiveHoursPerMonth: { kind: 'number', min: 0, max: MAX_COUNT },
    fixedMonthlyCosts: money, monthlyProfitGoal: money,
    targetProfitMargin: { kind: 'number', min: -10_000, max: 10_000 },
    taxRate: { kind: 'number', min: -10_000, max: 10_000 },
    variableCostRate: { kind: 'number', min: -10_000, max: 10_000 },
    updatedAt: text(40, { allowEmpty: true }),
  },
  maintenance: {
    id: id(), equipmentId: id(false), title: text(2000),
    description: text(NOTE, { optional: true, allowEmpty: true }),
    type: oneOf(['preventive', 'corrective']), status: oneOf(['scheduled', 'completed']),
    scheduledDate: date(), completedDate: date(true),
    cost: { kind: 'number', min: -MAX_MONEY, max: MAX_MONEY },
    notes: text(NOTE, { optional: true, allowEmpty: true }),
  },
  marketReferences: {
    id: id(), service: text(2000), competitor: text(2000),
    location: text(2000, { optional: true, allowEmpty: true }),
    price: money, unit: text(1000),
    source: text(10_000, { optional: true, allowEmpty: true }), date: date(),
    notes: text(NOTE, { optional: true, allowEmpty: true }),
  },
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function parseField(value: unknown, field: Field, path: string): unknown {
  switch (field.kind) {
    case 'text': {
      if (typeof value !== 'string') throw new BackupError(`${path}: deveria ser texto.`)
      if (value.length > field.max) throw new BackupError(`${path}: texto longo demais (máx. ${field.max}).`)
      if (!field.allowEmpty && value.trim() === '') throw new BackupError(`${path}: não pode ficar vazio.`)
      return value
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new BackupError(`${path}: número inválido.`)
      if (field.int && !Number.isInteger(value)) throw new BackupError(`${path}: deveria ser inteiro.`)
      if (value < field.min || value > field.max) throw new BackupError(`${path}: valor fora do intervalo permitido.`)
      return value
    }
    case 'enum': {
      if (typeof value !== 'string' || !field.values.includes(value)) throw new BackupError(`${path}: valor não reconhecido.`)
      return value
    }
    case 'date': {
      if (!isValidIsoDate(value)) throw new BackupError(`${path}: data inválida (esperado AAAA-MM-DD).`)
      return value
    }
    case 'list': {
      if (!Array.isArray(value)) throw new BackupError(`${path}: deveria ser uma lista.`)
      if (value.length > field.max) throw new BackupError(`${path}: itens demais (máx. ${field.max}).`)
      return value.map((entry, index) => parseRecord(entry, field.item, `${path}[${index}]`))
    }
  }
}

function parseRecord(raw: unknown, schema: Schema, path: string): Record<string, unknown> {
  if (!isPlainObject(raw)) throw new BackupError(`${path}: registro inválido.`)
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(schema)) {
    const value = Object.hasOwn(raw, key) ? raw[key] : undefined
    if (value === undefined || value === null) {
      if (field.optional) continue
      throw new BackupError(`${path}.${key}: campo obrigatório ausente.`)
    }
    out[key] = parseField(value, field, `${path}.${key}`)
  }
  return out // campos fora do esquema são descartados de propósito
}

/** Tabela `planning`: legado das versões 0.x. Mantém apenas valores primitivos com chaves seguras. */
function parseLegacyPlanning(raw: unknown, path: string): Record<string, unknown> {
  if (!isPlainObject(raw)) throw new BackupError(`${path}: registro inválido.`)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) continue
    if (typeof value === 'string' && value.length <= 500) out[key] = value
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value
    else if (typeof value === 'boolean') out[key] = value
  }
  if (typeof out.id !== 'string') throw new BackupError(`${path}.id: campo obrigatório ausente.`)
  return out
}

const MAX_REPORTED_ERRORS = 5

/** Valida e sanitiza todas as tabelas. Lança BackupError listando os primeiros problemas. */
export function sanitizeTables(raw: unknown): BackupTables {
  if (!isPlainObject(raw)) throw new BackupError('Backup sem a seção de tabelas.')

  const result = {} as BackupTables
  const problems: string[] = []
  let problemCount = 0

  for (const name of TABLES) {
    const rows = raw[name]
    if (rows === undefined && name === 'planning') { result[name] = []; continue }
    if (!Array.isArray(rows)) {
      throw new BackupError(`Backup incompleto: a tabela “${name}” está ausente ou inválida.`)
    }

    const clean: Record<string, unknown>[] = []
    const seen = new Set<unknown>()
    rows.forEach((row, index) => {
      const path = `${name}[${index}]`
      try {
        const record = name === 'planning'
          ? parseLegacyPlanning(row, path)
          : parseRecord(row, SCHEMAS[name], path)
        const key = name === 'planning' ? record.id : name === 'planningSettings' ? record.key : record.id
        if (key !== undefined) {
          if (seen.has(key)) throw new BackupError(`${path}: identificador duplicado (${String(key)}).`)
          seen.add(key)
        }
        clean.push(record)
      } catch (error) {
        problemCount++
        if (problems.length < MAX_REPORTED_ERRORS) {
          problems.push(error instanceof Error ? error.message : `${path}: registro inválido.`)
        }
      }
    })
    result[name] = clean
  }

  if (problemCount > 0) {
    const extra = problemCount > problems.length ? ` (+${problemCount - problems.length} outros)` : ''
    throw new BackupError(
      `O backup contém registros inválidos e não foi restaurado. ${problems.join(' ')}${extra}`,
      'CORRUPT',
    )
  }
  return result
}

/* ───────────────────────── Criptografia e hash ───────────────────────── */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function sha256Hex(content: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(content))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const AAD = encoder.encode(`${BACKUP_APP}:v${BACKUP_FORMAT_VERSION}`)

interface EncryptedEnvelope {
  app: typeof BACKUP_APP
  formatVersion: number
  encrypted: true
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string }
  cipher: { name: 'AES-GCM'; iv: string }
  data: string
}

async function encryptText(plain: string, password: string, iterations: number): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt, iterations)
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, encoder.encode(plain))
  return {
    app: BACKUP_APP,
    formatVersion: BACKUP_FORMAT_VERSION,
    encrypted: true,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(cipher)),
  }
}

async function decryptEnvelope(envelope: Record<string, unknown>, password: string): Promise<string> {
  const kdf = envelope.kdf as Record<string, unknown> | undefined
  const cipher = envelope.cipher as Record<string, unknown> | undefined
  const iterations = kdf?.iterations
  if (
    !isPlainObject(kdf) || !isPlainObject(cipher)
    || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256' || cipher.name !== 'AES-GCM'
    || typeof kdf.salt !== 'string' || typeof cipher.iv !== 'string' || typeof envelope.data !== 'string'
    || typeof iterations !== 'number' || !Number.isInteger(iterations)
    || iterations < KDF_MIN_ITERATIONS || iterations > KDF_MAX_ITERATIONS
  ) {
    throw new BackupError('Cabeçalho de criptografia inválido ou não suportado.', 'INVALID')
  }
  try {
    const key = await deriveKey(password, fromBase64(kdf.salt), iterations)
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(cipher.iv), additionalData: AAD },
      key,
      fromBase64(envelope.data),
    )
    return decoder.decode(plain)
  } catch {
    // AES-GCM não distingue "senha errada" de "arquivo adulterado": ambos falham na autenticação.
    throw new BackupError('Senha incorreta ou arquivo de backup adulterado/corrompido.', 'WRONG_PASSWORD')
  }
}

/* ───────────────────────── API pública ───────────────────────── */

export interface BackupPayload {
  app: typeof BACKUP_APP
  formatVersion: number
  createdAt: string
  appVersion: string
  counts: Record<string, number>
  checksum: string
  tables: BackupTables
}

export async function createBackupPayload(
  tables: BackupTables,
  appVersion: string,
  now: Date = new Date(),
): Promise<BackupPayload> {
  return {
    app: BACKUP_APP,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: now.toISOString(),
    appVersion,
    counts: Object.fromEntries(TABLES.map((name) => [name, tables[name].length])),
    checksum: `sha256:${await sha256Hex(JSON.stringify(tables))}`,
    tables,
  }
}

/** Serializa o backup. Com `password`, o conteúdo inteiro é criptografado (AES-256-GCM). */
export async function serializeBackup(
  payload: BackupPayload,
  password?: string,
  iterations: number = KDF_ITERATIONS,
): Promise<string> {
  const plain = JSON.stringify(payload)
  if (!password) return JSON.stringify(payload, null, 2)
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new BackupError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`)
  }
  return JSON.stringify(await encryptText(plain, password, iterations))
}

export function isEncryptedBackup(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text)
    return isPlainObject(parsed) && parsed.encrypted === true
  } catch {
    return false
  }
}

export interface ParsedBackup {
  tables: BackupTables
  createdAt: string
  formatVersion: number
  encrypted: boolean
  /** true = SHA-256 conferido; null = backup antigo (v1) sem checksum. */
  checksumVerified: boolean | null
  counts: Record<string, number>
}

export async function parseBackup(text: string, password?: string): Promise<ParsedBackup> {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('Arquivo grande demais para ser um backup válido.', 'TOO_LARGE')

  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    throw new BackupError('O arquivo não é um JSON válido.')
  }
  if (!isPlainObject(root) || root.app !== BACKUP_APP) throw new BackupError('Este arquivo não é um backup do WenLux Pricer.')

  const encrypted = root.encrypted === true
  if (encrypted) {
    if (!password) throw new BackupError('Este backup é protegido por senha.', 'PASSWORD_REQUIRED')
    try {
      root = JSON.parse(await decryptEnvelope(root, password))
    } catch (error) {
      if (error instanceof BackupError) throw error
      throw new BackupError('O conteúdo descriptografado está corrompido.', 'CORRUPT')
    }
    if (!isPlainObject(root) || root.app !== BACKUP_APP) throw new BackupError('Conteúdo do backup inválido.', 'CORRUPT')
  }

  const version = root.formatVersion
  if (version !== 1 && version !== BACKUP_FORMAT_VERSION) {
    throw new BackupError(`Versão de backup não suportada (${String(version)}). Atualize o aplicativo.`)
  }
  if (!isPlainObject(root.tables)) throw new BackupError('Backup sem a seção de tabelas.')

  let checksumVerified: boolean | null = null
  if (typeof root.checksum === 'string') {
    const expected = `sha256:${await sha256Hex(JSON.stringify(root.tables))}`
    if (expected !== root.checksum) {
      throw new BackupError('Falha na verificação de integridade: o arquivo foi alterado ou está corrompido.', 'CORRUPT')
    }
    checksumVerified = true
  } else if (version !== 1) {
    throw new BackupError('Backup sem checksum de integridade.', 'CORRUPT')
  }

  for (const name of REQUIRED_TABLES) {
    if (!Array.isArray(root.tables[name])) throw new BackupError(`Backup incompleto: a tabela “${name}” está ausente ou inválida.`)
  }
  const tables = sanitizeTables(root.tables)

  return {
    tables,
    createdAt: typeof root.createdAt === 'string' ? root.createdAt.slice(0, 40) : '',
    formatVersion: version,
    encrypted,
    checksumVerified,
    counts: Object.fromEntries(TABLES.map((name) => [name, tables[name].length])),
  }
}
