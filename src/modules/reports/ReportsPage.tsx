import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, ClipboardCheck, Download, FileSpreadsheet } from 'lucide-react'
import { db, type Budget, type Equipment, type Expense, type MaintenanceRecord, type Service, type Transaction } from '../../database/db'
import { downloadCsv } from '../../lib/csv'
import { currency, dateLabel, inMonth, localMonth } from '../../lib/format'
import { useDbData } from '../../lib/useDbData'

interface ReportData {
  transactions: Transaction[]
  expenses: Expense[]
  budgets: Budget[]
  services: Service[]
  equipment: Equipment[]
  maintenance: MaintenanceRecord[]
}

const EMPTY: ReportData = { transactions: [], expenses: [], budgets: [], services: [], equipment: [], maintenance: [] }
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const invalidAmount = (value: number) => !Number.isFinite(value) || value <= 0

async function loadReportData(): Promise<ReportData> {
  const [transactions, expenses, budgets, services, equipment, maintenance] = await Promise.all([
    db.transactions.toArray(), db.expenses.toArray(), db.budgets.toArray(),
    db.services.toArray(), db.equipment.toArray(), db.maintenance.toArray(),
  ])
  return { transactions, expenses, budgets, services, equipment, maintenance }
}

export default function ReportsPage() {
  const [month, setMonth] = useState(localMonth())
  const { data, loading, error } = useDbData(loadReportData, EMPTY)
  const { transactions, expenses, budgets, services, equipment, maintenance } = data

  const monthTx = useMemo(() => transactions.filter((t) => inMonth(t.date, month)), [transactions, month])
  const monthExp = useMemo(() => expenses.filter((e) => inMonth(e.date, month)), [expenses, month])
  const approved = useMemo(() => budgets.filter((b) => b.status === 'approved'), [budgets])
  const draftSent = useMemo(() => budgets.filter((b) => b.status === 'draft' || b.status === 'sent'), [budgets])

  const income = sum(monthTx.filter((t) => t.type === 'income').map((t) => t.amount))
  const cashOut = sum(monthTx.filter((t) => t.type === 'expense').map((t) => t.amount))
  const expensesTracked = sum(monthExp.map((e) => e.amount))
  const maintCosts = sum(maintenance.filter((m) => m.status === 'completed').map((m) => m.cost))

  const categoryTotals = useMemo(() => {
    const totals = new Map<string, number>()
    for (const e of monthExp) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount)
    for (const t of monthTx.filter((item) => item.type === 'expense')) {
      const key = `Caixa: ${t.category}`
      totals.set(key, (totals.get(key) ?? 0) + t.amount)
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1])
  }, [monthExp, monthTx])

  const serviceProfit = useMemo(() => approved.map((b) => {
    const profit = b.suggestedPrice - b.estimatedCost
    return {
      id: b.id,
      service: services.find((s) => s.id === b.serviceId)?.name ?? b.description,
      client: b.client,
      price: b.suggestedPrice,
      cost: b.estimatedCost,
      profit,
      margin: b.suggestedPrice > 0 ? (profit / b.suggestedPrice) * 100 : 0,
      date: b.date,
    }
  }).sort((a, b) => b.profit - a.profit), [approved, services])

  const issues = useMemo(() => {
    const list: string[] = []
    for (const t of transactions) {
      if (invalidAmount(t.amount)) list.push(`Movimentação #${t.id ?? '?'} possui valor inválido.`)
      if (!t.date) list.push(`Movimentação #${t.id ?? '?'} sem data.`)
      if (t.budgetId && !budgets.some((b) => b.id === t.budgetId)) {
        list.push(`Movimentação #${t.id ?? '?'} referencia orçamento inexistente (${t.budgetId}).`)
      }
    }
    for (const e of expenses) {
      if (invalidAmount(e.amount)) list.push(`Despesa “${e.description}” possui valor inválido.`)
      if (!e.date) list.push(`Despesa “${e.description}” sem data.`)
    }
    for (const b of budgets) {
      if (!Number.isFinite(b.suggestedPrice) || b.suggestedPrice < 0) list.push(`Orçamento #${b.id ?? '?'} possui preço inválido.`)
      if (b.serviceId && !services.some((s) => s.id === b.serviceId)) list.push(`Orçamento #${b.id ?? '?'} referencia serviço removido.`)
    }
    for (const m of maintenance) {
      if (!equipment.some((e) => e.id === m.equipmentId)) list.push(`Manutenção #${m.id ?? '?'} referencia equipamento inexistente.`)
      if (m.cost < 0 || !Number.isFinite(m.cost)) list.push(`Manutenção #${m.id ?? '?'} tem custo inválido.`)
    }
    for (const s of services) {
      for (const usage of s.equipmentUsage ?? []) {
        if (!equipment.some((e) => e.id === usage.equipmentId)) {
          list.push(`Serviço “${s.name}” usa um equipamento excluído — o custo de depreciação está subestimado.`)
        }
      }
    }
    return list
  }, [transactions, expenses, budgets, services, maintenance, equipment])

  function exportPeriod() {
    const rows: unknown[][] = [
      ['Tipo', 'Data', 'Descrição', 'Categoria', 'Valor (R$)', 'Status / classificação', 'Cliente / vínculo'],
      ...monthTx.map((t) => [t.type === 'income' ? 'Recebimento de caixa' : 'Saída de caixa', t.date, t.description, t.category, t.amount, t.type, t.budgetId ?? '']),
      ...monthExp.map((e) => ['Despesa cadastrada', e.date, e.description, e.category, e.amount, e.type, '']),
      ...budgets.filter((b) => inMonth(b.date, month)).map((b) => ['Orçamento', b.date, b.description, '', b.suggestedPrice, b.status, b.client]),
    ]
    downloadCsv(rows, `wenlux-relatorio-${month || 'periodo'}.csv`)
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Relatórios e auditoria</h1>
        <p className="mt-1 text-sm text-gray-400">Consolide dados por período e identifique inconsistências para revisão.</p>
      </header>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <label htmlFor="report-month" className="text-sm text-gray-300">Período</label>
        <input id="report-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white" />
        <button onClick={exportPeriod} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white"><Download size={16} />Exportar CSV</button>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Recebimentos registrados" value={currency(income)} hint="Caixa no período" />
        <Metric title="Saídas registradas" value={currency(cashOut)} hint="Movimentações de caixa" />
        <Metric title="Saldo de caixa" value={currency(income - cashOut)} hint="Entradas menos saídas" />
        <Metric title="Despesas cadastradas" value={currency(expensesTracked)} hint="Registro de despesas, separado do caixa" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-white"><FileSpreadsheet size={18} className="text-violet-300" />Despesas por categoria</h2>
          {categoryTotals.length
            ? categoryTotals.map(([category, value]) => (
              <div key={category} className="mb-3 flex items-center justify-between gap-3">
                <span className="text-sm text-gray-300">{category}</span>
                <span className="font-medium text-white">{currency(value)}</span>
              </div>
            ))
            : <p className="text-sm text-gray-500">Sem registros neste período.</p>}
        </section>
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="mb-4 font-semibold text-white">Resumo comercial</h2>
          <Row label="Orçamentos aprovados (total histórico)" value={String(approved.length)} />
          <Row label="Valor aprovado (histórico)" value={currency(sum(approved.map((b) => b.suggestedPrice)))} />
          <Row label="Em rascunho ou enviados" value={String(draftSent.length)} />
          <Row label="Serviços cadastrados" value={String(services.length)} />
          <Row label="Equipamentos cadastrados" value={String(equipment.length)} />
          <Row label="Custos de manutenção concluída" value={currency(maintCosts)} />
        </section>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="mb-3 font-semibold text-white">Rentabilidade estimada dos orçamentos aprovados</h2>
        {serviceProfit.length === 0
          ? <p className="text-sm text-gray-500">Nenhum orçamento aprovado para avaliar.</p>
          : (
            <div className="space-y-2">
              {serviceProfit.map((r) => (
                <div key={r.id} className="grid gap-2 rounded-lg border border-slate-800 p-3 sm:grid-cols-5">
                  <div className="sm:col-span-2">
                    <p className="text-sm font-medium text-white">{r.service}</p>
                    <p className="text-xs text-gray-500">{r.client} · {dateLabel(r.date)}</p>
                  </div>
                  <div><p className="text-xs text-gray-500">Preço</p><p className="text-sm text-white">{currency(r.price)}</p></div>
                  <div><p className="text-xs text-gray-500">Custo estimado</p><p className="text-sm text-white">{currency(r.cost)}</p></div>
                  <div>
                    <p className="text-xs text-gray-500">Lucro / margem estimada</p>
                    <p className={`text-sm font-medium ${r.profit >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{currency(r.profit)} · {r.margin.toFixed(1)}%</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        <p className="mt-3 text-xs text-gray-500">Estimativa baseada no custo e preço salvos no orçamento. Não representa lucro contábil ou dinheiro recebido.</p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-white"><ClipboardCheck size={18} className="text-violet-300" />Auditoria básica de integridade</h2>
        {loading
          ? <p className="text-sm text-gray-500">Verificando registros…</p>
          : issues.length === 0
            ? <div className="flex items-center gap-2 rounded-lg bg-emerald-500/5 p-3 text-sm text-emerald-300"><CheckCircle2 size={18} />Nenhuma inconsistência básica encontrada nos registros verificados.</div>
            : (
              <div className="space-y-2">
                <p className="text-sm text-amber-300">{issues.length} alerta(s) encontrados. Confira antes de tomar decisões financeiras.</p>
                {issues.map((issue, i) => (
                  <div key={i} className="flex gap-2 rounded-lg bg-amber-500/5 p-3 text-sm text-amber-200/80"><AlertCircle size={16} className="shrink-0" />{issue}</div>
                ))}
              </div>
            )}
        <p className="mt-3 text-xs text-gray-500">Esta verificação é automática e limitada a vínculos e valores básicos. Não substitui conciliação bancária ou revisão contábil. Despesas cadastradas e saídas do caixa são exibidas separadamente para evitar soma duplicada.</p>
      </section>

      <p className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs text-gray-400">Exportação CSV pode ser aberta no Excel ou LibreOffice. Relatórios não são demonstrações contábeis oficiais.</p>
    </div>
  )
}

function Metric({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <p className="text-sm text-gray-400">{title}</p>
      <p className="mt-2 text-xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-800 py-2 last:border-0">
      <span className="text-sm text-gray-400">{label}</span>
      <strong className="text-sm text-white">{value}</strong>
    </div>
  )
}
