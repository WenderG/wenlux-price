import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Equipment, PlanningSettings, ServiceStage } from '../database/db.ts'
import {
  calculateDepreciation, calculateEquipmentCost, calculateMonthlyRevenueReference,
  calculateServicePrice, DEFAULT_PLANNING_SETTINGS, getEquipmentHourlyCost, getStageMultiplier, legacyStages,
} from './pricing.ts'

const settings: PlanningSettings = {
  ...DEFAULT_PLANNING_SETTINGS,
  monthlyRemuneration: 4000,
  productiveHoursPerMonth: 100, // R$ 40/h
  fixedMonthlyCosts: 1000,      // R$ 10/h
  targetProfitMargin: 20,
  taxRate: 6,
  variableCostRate: 4,
}
const stage = (hours: number, level: ServiceStage['complexity'] = 'low'): ServiceStage => ({
  id: 's', name: 'x', hours, complexity: level, specialization: level, responsibility: level,
})
const drone: Equipment = {
  id: 1, name: 'Drone', category: 'Drone', purchaseValue: 6000, purchaseDate: '2025-01-10',
  usefulLifeMonths: 30, residualValue: 0, productiveHoursPerMonth: 20,
} // 200/mês -> R$ 10/h

test('multiplicador de nível: aditivo (0%, +5%, +15% por critério)', () => {
  assert.equal(getStageMultiplier(stage(1, 'low')), 1)
  assert.ok(Math.abs(getStageMultiplier(stage(1, 'medium')) - 1.15) < 1e-9)
  assert.ok(Math.abs(getStageMultiplier(stage(1, 'high')) - 1.45) < 1e-9)
})

test('preço: custo, mínimo e recomendado', () => {
  const r = calculateServicePrice({ stages: [stage(10)], equipmentCost: 100, settings })
  assert.equal(r.laborCost, 400)
  assert.equal(r.fixedCostAllocation, 100)
  assert.equal(r.totalCost, 600)
  assert.ok(Math.abs((r.minimumPrice ?? 0) - 600 / 0.9) < 1e-9)    // 1 - 10%
  assert.ok(Math.abs((r.suggestedPrice ?? 0) - 600 / 0.7) < 1e-9)  // 1 - 10% - 20%
  // lucro efetivo = margem alvo
  assert.ok(Math.abs((r.effectiveMargin ?? 0) - 20) < 1e-9)
})

test('preço: não calcula sem remuneração/horas ou com deduções >= 100%', () => {
  assert.equal(calculateServicePrice({ stages: [stage(1)], equipmentCost: 0, settings: DEFAULT_PLANNING_SETTINGS }).canCalculatePrice, false)
  assert.equal(calculateServicePrice({ stages: [], equipmentCost: 0, settings }).canCalculatePrice, false)
  const impossible = { ...settings, targetProfitMargin: 90 }
  assert.equal(calculateServicePrice({ stages: [stage(1)], equipmentCost: 0, settings: impossible }).suggestedPrice, null)
})

test('equipamento: custo por hora e itens incompletos são sinalizados (não ficam 0 em silêncio)', () => {
  assert.equal(getEquipmentHourlyCost(drone), 10)
  const broken: Equipment = { ...drone, id: 2, name: 'Sem horas', productiveHoursPerMonth: undefined }
  assert.equal(getEquipmentHourlyCost(broken), null)

  const result = calculateEquipmentCost(
    [{ equipmentId: 1, hours: 3 }, { equipmentId: 2, hours: 2 }, { equipmentId: 99, hours: 1 }],
    [drone, broken],
  )
  assert.equal(result.cost, 30)
  assert.deepEqual(result.issues.map((i) => i.reason), ['incomplete', 'missing'])
})

test('depreciação: valor atual não cai abaixo do residual e meses incompletos não contam', () => {
  const d = calculateDepreciation(drone, new Date(2025, 5, 9)) // 5 meses e 30 dias -> 4 completos
  assert.equal(d.monthlyDepreciation, 200)
  assert.equal(d.currentValue, 6000 - 200 * 4)
  const old = calculateDepreciation(drone, new Date(2040, 0, 1))
  assert.equal(old.currentValue, 0)
  const bad = calculateDepreciation({ ...drone, usefulLifeMonths: 0 }, new Date(2026, 0, 1))
  assert.equal(bad.monthlyDepreciation, 0) // sem Infinity/NaN
})

test('serviço legado sem etapas vira uma etapa única', () => {
  const stages = legacyStages({ name: 'x', category: 'y', estimatedHours: 3 })
  assert.equal(stages.length, 1)
  assert.equal(stages[0].hours, 3)
})

test('faturamento de referência', () => {
  const ref = calculateMonthlyRevenueReference({ ...settings, monthlyProfitGoal: 1000 })
  assert.ok(Math.abs((ref ?? 0) - 6000 / 0.9) < 1e-9)
  assert.equal(calculateMonthlyRevenueReference({ ...settings, taxRate: 100 }), null)
})
