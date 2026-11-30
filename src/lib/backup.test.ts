import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BackupError, createBackupPayload, isEncryptedBackup, parseBackup, sanitizeTables, serializeBackup,
  TABLES, type BackupTables,
} from './backup.ts'

const ITER = 100_000 // mínimo aceito pelo importador; mantém o teste rápido

function sampleTables(): BackupTables {
  const empty = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as BackupTables
  return {
    ...empty,
    equipment: [{ id: 1, name: 'Drone', category: 'Drone', purchaseValue: 6000, purchaseDate: '2025-01-10', usefulLifeMonths: 30, residualValue: 0, productiveHoursPerMonth: 20 }],
    services: [{
      id: 1, name: 'Filmagem', category: 'Audiovisual', estimatedHours: 3,
      equipmentUsage: [{ equipmentId: 1, hours: 2 }],
      stages: [{ id: 'a', name: 'Voo', hours: 3, complexity: 'low', specialization: 'medium', responsibility: 'high' }],
    }],
    budgets: [{ id: 1, serviceId: 1, client: 'Ana', description: 'x', estimatedCost: 100, suggestedPrice: 150, status: 'approved', date: '2026-11-03' }],
    transactions: [{ id: 1, description: 'Sinal', amount: 50, type: 'income', category: 'Adiantamento', date: '2026-11-04', budgetId: 1 }],
    planningSettings: [{ key: 'main', monthlyRemuneration: 3000, minimumRemunerationReference: 0, productiveHoursPerMonth: 80, fixedMonthlyCosts: 800, monthlyProfitGoal: 0, targetProfitMargin: 20, taxRate: 6, variableCostRate: 2, updatedAt: '2026-11-01T10:00:00.000Z' }],
  }
}
const asV1 = (tables: unknown) => JSON.stringify({ app: 'WenLux Pricer', formatVersion: 1, createdAt: 'x', tables })
const rejects = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => e instanceof BackupError && e.code === code)

test('ida e volta sem criptografia, com checksum verificado', async () => {
  const tables = sampleTables()
  const text = await serializeBackup(await createBackupPayload(tables, '1.1.0'))
  assert.equal(isEncryptedBackup(text), false)
  const parsed = await parseBackup(text)
  assert.equal(parsed.checksumVerified, true)
  assert.deepEqual(parsed.tables, tables)
  assert.equal(parsed.counts.budgets, 1)
})

test('ida e volta criptografada; senha ausente/errada é recusada', async () => {
  const tables = sampleTables()
  const text = await serializeBackup(await createBackupPayload(tables, '1.1.0'), 'senha-forte-123', ITER)
  assert.equal(isEncryptedBackup(text), true)
  assert.ok(!text.includes('Ana'), 'dados do cliente não podem aparecer em texto claro')
  assert.ok(!text.includes('Drone'))
  await rejects(parseBackup(text), 'PASSWORD_REQUIRED')
  await rejects(parseBackup(text, 'senha-errada-999'), 'WRONG_PASSWORD')
  const parsed = await parseBackup(text, 'senha-forte-123')
  assert.equal(parsed.encrypted, true)
  assert.deepEqual(parsed.tables, tables)
})

test('backup criptografado adulterado falha na autenticação', async () => {
  const text = await serializeBackup(await createBackupPayload(sampleTables(), '1.1.0'), 'senha-forte-123', ITER)
  const envelope = JSON.parse(text)
  const bytes = Buffer.from(envelope.data, 'base64')
  bytes[10] ^= 0xff
  envelope.data = bytes.toString('base64')
  await rejects(parseBackup(JSON.stringify(envelope), 'senha-forte-123'), 'WRONG_PASSWORD')
})

test('senha curta é recusada na exportação', async () => {
  await assert.rejects(serializeBackup(await createBackupPayload(sampleTables(), '1'), 'curta'), BackupError)
})

test('KDF com iterações absurdas (DoS) é recusado', async () => {
  const text = await serializeBackup(await createBackupPayload(sampleTables(), '1'), 'senha-forte-123', ITER)
  const envelope = JSON.parse(text)
  envelope.kdf.iterations = 4_000_000_000
  await rejects(parseBackup(JSON.stringify(envelope), 'senha-forte-123'), 'INVALID')
})

test('arquivo adulterado manualmente é detectado pelo checksum', async () => {
  const text = await serializeBackup(await createBackupPayload(sampleTables(), '1.1.0'))
  const tampered = text.replace('"amount": 50', '"amount": 5000000')
  assert.notEqual(tampered, text)
  await rejects(parseBackup(tampered), 'CORRUPT')
})

test('backup v1 (sem checksum) ainda é aceito e campos desconhecidos são descartados', async () => {
  const tables: Record<string, unknown> = { ...sampleTables() }
  delete tables.planning // tabela legada ausente é tolerada
  ;(tables.expenses as unknown[]) = [{ id: 1, description: 'Gasolina', category: 'Combustível', amount: 80, type: 'variable', date: '2026-11-02', injected: '<script>', ['__proto__']: { admin: true } }]
  const parsed = await parseBackup(asV1(tables))
  assert.equal(parsed.checksumVerified, null)
  assert.deepEqual(parsed.tables.expenses[0], { id: 1, description: 'Gasolina', category: 'Combustível', amount: 80, type: 'variable', date: '2026-11-02' })
  assert.deepEqual(parsed.tables.planning, [])
})

test('registros inválidos recusam a restauração inteira e apontam o caminho', async () => {
  const bad = (mutate: (t: BackupTables) => void) => {
    const t = sampleTables(); mutate(t); return parseBackup(asV1(t))
  }
  await rejects(bad((t) => { t.transactions[0].date = '2026-13-45' }), 'CORRUPT')
  await rejects(bad((t) => { t.transactions[0].amount = '50' }), 'CORRUPT')
  await rejects(bad((t) => { t.transactions[0].amount = Number.POSITIVE_INFINITY }), 'CORRUPT')
  await rejects(bad((t) => { t.transactions[0].type = 'transfer' }), 'CORRUPT')
  await rejects(bad((t) => { t.budgets[0].status = 'hacked' }), 'CORRUPT')
  await rejects(bad((t) => { delete t.budgets[0].client }), 'CORRUPT')
  await rejects(bad((t) => { t.services[0].stages = 'x' }), 'CORRUPT')
  await rejects(bad((t) => { t.equipment.push({ ...t.equipment[0] }) }), 'CORRUPT') // id duplicado
  await assert.rejects(bad((t) => { t.transactions[0].date = 'x' }), /transactions\[0\]\.date/)
})

test('estrutura inválida: app errado, tabela ausente, JSON quebrado, versão futura', async () => {
  await rejects(parseBackup('{nao e json'), 'INVALID')
  await rejects(parseBackup(JSON.stringify({ app: 'Outro', formatVersion: 1, tables: {} })), 'INVALID')
  await rejects(parseBackup(JSON.stringify({ app: 'WenLux Pricer', formatVersion: 99, tables: {} })), 'INVALID')
  const t: Record<string, unknown> = { ...sampleTables() }
  delete t.budgets
  await rejects(parseBackup(asV1(t)), 'INVALID')
  assert.throws(() => sanitizeTables(null), BackupError)
})

test('dados legados já gravados pelo app (valores extremos) continuam restauráveis', async () => {
  const t = sampleTables()
  t.equipment[0].productiveHoursPerMonth = 5000 // formulário antigo não limitava
  t.planningSettings[0].productiveHoursPerMonth = 900
  const parsed = await parseBackup(await serializeBackup(await createBackupPayload(t, '1.0.0')))
  assert.equal(parsed.tables.equipment[0].productiveHoursPerMonth, 5000)
})
