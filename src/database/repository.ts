/**
 * Operações que alteram mais de uma tabela. Rodam em UMA transação do IndexedDB:
 * ou tudo é gravado, ou nada — evita registros "órfãos" (manutenção sem equipamento,
 * movimentação ligada a orçamento inexistente etc.).
 */
import { db } from './db'

/* ── Equipamentos ── */

export async function getEquipmentDependents(id: number) {
  const [maintenance, services] = await Promise.all([
    db.maintenance.where('equipmentId').equals(id).count(),
    db.services.filter((s) => !!s.equipmentUsage?.some((u) => u.equipmentId === id)).count(),
  ])
  return { maintenance, services }
}

/** Exclui o equipamento, o histórico de manutenção dele e remove o uso dele nos serviços. */
export async function deleteEquipmentCascade(id: number): Promise<void> {
  await db.transaction('rw', db.equipment, db.maintenance, db.services, async () => {
    await db.maintenance.where('equipmentId').equals(id).delete()
    const affected = await db.services.filter((s) => !!s.equipmentUsage?.some((u) => u.equipmentId === id)).toArray()
    for (const service of affected) {
      await db.services.update(service.id!, {
        equipmentUsage: (service.equipmentUsage ?? []).filter((u) => u.equipmentId !== id),
      })
    }
    await db.equipment.delete(id)
  })
}

/* ── Orçamentos ── */

export async function getBudgetDependents(id: number) {
  return { transactions: await db.transactions.where('budgetId').equals(id).count() }
}

/** Exclui o orçamento e desvincula (sem apagar) as movimentações de caixa ligadas a ele. */
export async function deleteBudgetSafely(id: number): Promise<void> {
  await db.transaction('rw', db.budgets, db.transactions, async () => {
    await db.transactions.where('budgetId').equals(id).modify((t) => {
      delete t.budgetId
    })
    await db.budgets.delete(id)
  })
}

/* ── Serviços ── */

export async function getServiceDependents(id: number) {
  return { budgets: await db.budgets.filter((b) => b.serviceId === id).count() }
}

/** Exclui o serviço; orçamentos já emitidos são preservados (guardam custo e preço próprios). */
export async function deleteServiceSafely(id: number): Promise<void> {
  await db.transaction('rw', db.services, db.budgets, async () => {
    await db.budgets.filter((b) => b.serviceId === id).modify((b) => {
      delete b.serviceId
    })
    await db.services.delete(id)
  })
}
