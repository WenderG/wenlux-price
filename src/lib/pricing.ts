/**
 * Regras de precificação — fonte única de verdade.
 * (Antes existiam src/lib/pricing.ts e src/utils/pricing.ts com lógicas divergentes
 * e cópias de getEquipmentHourlyCost em três telas.)
 */
import type {
  Equipment,
  EquipmentUsage,
  PlanningSettings,
  Service,
  ServiceStage,
} from '../database/db.ts'

export const DEFAULT_PLANNING_SETTINGS: PlanningSettings = {
  key: 'main',
  monthlyRemuneration: 0,
  minimumRemunerationReference: 0,
  productiveHoursPerMonth: 80,
  fixedMonthlyCosts: 0,
  monthlyProfitGoal: 0,
  targetProfitMargin: 20,
  taxRate: 0,
  variableCostRate: 0,
  updatedAt: '',
}

/** Máximo de horas num mês (24 h × 31 dias). */
export const MAX_HOURS_PER_MONTH = 744
/** Limite de sanidade para horas de uma única etapa/uso de equipamento. */
export const MAX_STAGE_HOURS = 1000

/* ───────────────────────── Mão de obra ───────────────────────── */

function levelAdjustment(level: ServiceStage['complexity']): number {
  if (level === 'high') return 0.15
  if (level === 'medium') return 0.05
  return 0
}

/** Os adicionais de nível são somados (não compostos): baixa 0%, média +5%, alta +15% por critério. */
export function getStageMultiplier(stage: ServiceStage): number {
  return 1
    + levelAdjustment(stage.complexity)
    + levelAdjustment(stage.specialization)
    + levelAdjustment(stage.responsibility)
}

/** Serviços criados em versões antigas não têm etapas: gera uma etapa única equivalente. */
export function legacyStages(service: Service): ServiceStage[] {
  if (service.stages?.length) return service.stages
  return [{
    id: 'legacy-stage',
    name: 'Execução do serviço',
    hours: service.estimatedHours,
    complexity: service.complexityLevel ?? 'low',
    specialization: service.specializationLevel ?? 'low',
    responsibility: service.responsibilityLevel ?? 'low',
  }]
}

/* ───────────────────────── Equipamentos ───────────────────────── */

export function getMonthlyDepreciation(item: Equipment): number | null {
  if (!(item.usefulLifeMonths > 0)) return null
  const base = item.purchaseValue - item.residualValue
  return Number.isFinite(base) && base >= 0 ? base / item.usefulLifeMonths : null
}

/** Custo de depreciação por hora de uso. `null` = não foi possível calcular (dados incompletos). */
export function getEquipmentHourlyCost(item: Equipment): number | null {
  const hours = item.productiveHoursPerMonth ?? 0
  const monthly = getMonthlyDepreciation(item)
  if (monthly === null || !(hours > 0)) return null
  return monthly / hours
}

export interface EquipmentIssue {
  equipmentId: number
  name?: string
  reason: 'missing' | 'incomplete'
}

export interface EquipmentCostResult {
  cost: number
  /** Itens que ficaram de fora do custo — o preço pode estar SUBESTIMADO. */
  issues: EquipmentIssue[]
}

export function calculateEquipmentCost(
  usage: EquipmentUsage[] | undefined,
  equipmentList: Equipment[],
): EquipmentCostResult {
  let cost = 0
  const issues: EquipmentIssue[] = []

  for (const used of usage ?? []) {
    const item = equipmentList.find((entry) => entry.id === used.equipmentId)
    if (!item) {
      issues.push({ equipmentId: used.equipmentId, reason: 'missing' })
      continue
    }
    const hourly = getEquipmentHourlyCost(item)
    if (hourly === null) {
      issues.push({ equipmentId: used.equipmentId, name: item.name, reason: 'incomplete' })
      continue
    }
    cost += hourly * used.hours
  }
  return { cost, issues }
}

export function describeEquipmentIssues(issues: EquipmentIssue[]): string {
  if (issues.length === 0) return ''
  const names = issues.map((i) => (i.reason === 'missing'
    ? 'equipamento excluído'
    : `${i.name} (sem vida útil/horas produtivas)`))
  return `Custo de equipamentos incompleto: ${names.join('; ')}.`
}

export interface Depreciation {
  monthlyDepreciation: number
  currentValue: number
  depreciationPerHour: number | null
}

export function calculateDepreciation(item: Equipment, now: Date = new Date()): Depreciation {
  const monthly = getMonthlyDepreciation(item) ?? 0
  const purchased = new Date(`${item.purchaseDate}T00:00:00`)

  let elapsed = Number.isNaN(purchased.getTime())
    ? 0
    : (now.getFullYear() - purchased.getFullYear()) * 12 + now.getMonth() - purchased.getMonth()
  if (!Number.isNaN(purchased.getTime()) && now.getDate() < purchased.getDate()) elapsed--
  elapsed = Math.max(0, elapsed)

  const depreciable = Math.max(0, item.purchaseValue - item.residualValue)
  const accumulated = Math.min(monthly * elapsed, depreciable)

  return {
    monthlyDepreciation: monthly,
    currentValue: Math.max(item.residualValue, item.purchaseValue - accumulated),
    depreciationPerHour: getEquipmentHourlyCost(item),
  }
}

/* ───────────────────────── Preço do serviço ───────────────────────── */

export interface PriceCalculation {
  totalHours: number
  laborCost: number
  fixedCostAllocation: number
  equipmentCost: number
  totalCost: number
  minimumPrice: number | null
  suggestedPrice: number | null
  estimatedProfit: number | null
  effectiveMargin: number | null
  canCalculatePrice: boolean
}

export function calculateServicePrice(input: {
  stages: ServiceStage[]
  /** Depreciação + custos específicos do orçamento (deslocamento, materiais…). */
  equipmentCost: number
  settings: PlanningSettings
}): PriceCalculation {
  const { stages, equipmentCost, settings } = input
  const totalHours = stages.reduce((sum, stage) => sum + stage.hours, 0)
  const hours = settings.productiveHoursPerMonth

  const hourlyRemuneration = hours > 0 ? settings.monthlyRemuneration / hours : 0
  const hourlyFixedAllocation = hours > 0 ? settings.fixedMonthlyCosts / hours : 0

  const laborCost = stages.reduce(
    (sum, stage) => sum + stage.hours * hourlyRemuneration * getStageMultiplier(stage),
    0,
  )
  const fixedCostAllocation = totalHours * hourlyFixedAllocation
  const totalCost = laborCost + fixedCostAllocation + equipmentCost

  // Tributos e custos variáveis incidem sobre o preço de venda (markup por "divisor").
  const deductions = (settings.taxRate + settings.variableCostRate) / 100
  const margin = settings.targetProfitMargin / 100
  const minimumDenominator = 1 - deductions
  const suggestedDenominator = 1 - deductions - margin

  const canCalculatePrice = hours > 0
    && settings.monthlyRemuneration > 0
    && minimumDenominator > 0
    && suggestedDenominator > 0
    && totalHours > 0

  const minimumPrice = canCalculatePrice ? totalCost / minimumDenominator : null
  const suggestedPrice = canCalculatePrice ? totalCost / suggestedDenominator : null
  const estimatedProfit = suggestedPrice === null
    ? null
    : suggestedPrice - totalCost - suggestedPrice * deductions
  const effectiveMargin = suggestedPrice && estimatedProfit !== null
    ? (estimatedProfit / suggestedPrice) * 100
    : null

  return {
    totalHours, laborCost, fixedCostAllocation, equipmentCost, totalCost,
    minimumPrice, suggestedPrice, estimatedProfit, effectiveMargin, canCalculatePrice,
  }
}

/**
 * Faturamento mensal de referência: remuneração + custos fixos + meta de lucro,
 * corrigidos pelos tributos/custos variáveis. A depreciação de equipamentos
 * é tratada à parte (por serviço), como explica a tela de Planejamento.
 */
export function calculateMonthlyRevenueReference(settings: PlanningSettings): number | null {
  const contributionRate = 1 - (settings.taxRate + settings.variableCostRate) / 100
  if (contributionRate <= 0) return null
  return (
    settings.monthlyRemuneration + settings.fixedMonthlyCosts + settings.monthlyProfitGoal
  ) / contributionRate
}
