
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { db, type MarketReference } from '../../database/db'
import { currency, dateLabel, localDate, safeHttpUrl } from '../../lib/format'
import { useDbData } from '../../lib/useDbData'
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  ChartNoAxesCombined,
  ExternalLink,
} from 'lucide-react'

const today = localDate
const input =
  'w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-violet-500'

export default function MarketPage() {
  const {
    data: rows,
    error: loadError,
    reload,
  } = useDbData(
    () => db.marketReferences.orderBy('date').reverse().toArray(),
    [] as MarketReference[],
  )

  const [search, setSearch] = useState('')
  const [show, setShow] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [service, setService] = useState('')
  const [competitor, setCompetitor] = useState('')
  const [location, setLocation] = useState('')
  const [price, setPrice] = useState('')
  const [unit, setUnit] = useState('Por serviço')
  const [source, setSource] = useState('')
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [actionError, setError] = useState('')

  const error = loadError || actionError

  const filtered = useMemo(
    () =>
      rows.filter((r) =>
        `${r.service} ${r.competitor} ${r.location ?? ''} ${r.notes ?? ''}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [rows, search],
  )

  const avg = filtered.length
    ? filtered.reduce((s, r) => s + r.price, 0) / filtered.length
    : 0

  function reset() {
    setShow(false)
    setEditId(null)
    setService('')
    setCompetitor('')
    setLocation('')
    setPrice('')
    setUnit('Por serviço')
    setSource('')
    setDate(today())
    setNotes('')
    setError('')
  }

  function edit(r: MarketReference) {
    setEditId(r.id ?? null)
    setService(r.service)
    setCompetitor(r.competitor)
    setLocation(r.location ?? '')
    setPrice(String(r.price))
    setUnit(r.unit)
    setSource(r.source ?? '')
    setDate(r.date)
    setNotes(r.notes ?? '')
    setShow(true)
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()

    const p = Number(price.replace(',', '.'))

    if (!service.trim() || !competitor.trim()) {
      return setError('Preencha serviço e concorrente/referência.')
    }

    if (!Number.isFinite(p) || p <= 0) {
      return setError('Informe um preço válido.')
    }

    if (!date) {
      return setError('Informe a data da referência.')
    }

    const data: MarketReference = {
      service: service.trim(),
      competitor: competitor.trim(),
      location: location.trim(),
      price: p,
      unit,
      source: source.trim(),
      date,
      notes: notes.trim(),
    }

    try {
      if (editId !== null) {
        await db.marketReferences.put({ ...data, id: editId })
      } else {
        await db.marketReferences.add(data)
      }

      reset()
      reload()
    } catch {
      setError('Não foi possível salvar a referência.')
    }
  }

  async function remove(r: MarketReference) {
    if (
      r.id === undefined ||
      !window.confirm(`Excluir referência de ${r.competitor}?`)
    ) {
      return
    }

    try {
      await db.marketReferences.delete(r.id)
      setError('')
      reload()
    } catch {
      setError('Não foi possível excluir a referência.')
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Análise de mercado</h1>
          <p className="mt-1 text-sm text-gray-400">
            Registre referências de preços para comparar e posicionar suas ofertas.
          </p>
        </div>

        <button
          onClick={() => (show ? reset() : setShow(true))}
          className="flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 font-medium text-white"
        >
          {show ? <X size={18} /> : <Plus size={18} />}
          {show ? 'Cancelar' : 'Adicionar referência'}
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric
          label="Referências registradas"
          value={String(filtered.length)}
        />
        <Metric
          label="Média simples das referências"
          value={currency(avg)}
        />
        <Metric
          label="Menor referência"
          value={
            filtered.length
              ? currency(Math.min(...filtered.map((r) => r.price)))
              : '—'
          }
        />
      </div>

      {show && (
        <form
          onSubmit={submit}
          className="space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5"
        >
          <h2 className="font-semibold text-white">
            {editId !== null ? 'Editar referência' : 'Nova referência'}
          </h2>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Serviço comparado">
              <input
                className={input}
                value={service}
                onChange={(e) => setService(e.target.value)}
                placeholder="Ex.: fotografia de imóvel"
              />
            </Field>

            <Field label="Concorrente / referência">
              <input
                className={input}
                value={competitor}
                onChange={(e) => setCompetitor(e.target.value)}
                placeholder="Nome ou referência"
              />
            </Field>

            <Field label="Localidade">
              <input
                className={input}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Cidade / região"
              />
            </Field>

            <Field label="Preço (R$)">
              <input
                className={input}
                type="number"
                min="0.01"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>

            <Field label="Unidade de cobrança">
              <select
                className={input}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              >
                <option>Por serviço</option>
                <option>Por hora</option>
                <option>Por diária</option>
                <option>Por imóvel</option>
                <option>Por foto</option>
                <option>Pacote</option>
                <option>Outro</option>
              </select>
            </Field>

            <Field label="Data pesquisada">
              <input
                className={input}
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>

            <Field label="Link / fonte">
              <input
                className={input}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="URL, anúncio ou contato"
              />
            </Field>

            <Field label="Observações">
              <textarea
                className={input}
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </div>

          {error && <p className="text-sm text-rose-300">{error}</p>}

          <button className="rounded-lg bg-violet-600 px-5 py-2.5 font-medium text-white">
            Salvar referência
          </button>
        </form>
      )}

      {!show && error && (
        <p
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300"
        >
          {error}
        </p>
      )}

      <div className="relative">
        <Search
          className="absolute left-3 top-2.5 text-gray-500"
          size={17}
        />
        <input
          className={`${input} pl-9`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar serviço, concorrente ou local"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-10 text-center">
          <ChartNoAxesCombined className="mx-auto mb-3 text-gray-500" />
          <p className="font-medium text-white">
            Nenhuma referência cadastrada
          </p>
          <p className="mt-1 text-sm text-gray-400">
            Adicione preços pesquisados para começar a comparar.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <article
              key={r.id}
              className="rounded-xl border border-slate-800 bg-slate-900 p-4"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <h3 className="font-semibold text-white">{r.service}</h3>

                  <p className="mt-1 text-sm text-gray-400">
                    {r.competitor}
                    {r.location ? ` · ${r.location}` : ''} · {dateLabel(r.date)}
                  </p>

                  {r.notes && (
                    <p className="mt-2 text-sm text-gray-300">{r.notes}</p>
                  )}

                  {safeHttpUrl(r.source) ? (
                    <a
                      href={safeHttpUrl(r.source)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs text-violet-300"
                    >
                      <ExternalLink size={13} />
                      Fonte
                    </a>
                  ) : r.source ? (
                    <p className="mt-2 break-words text-xs text-gray-400">
                      Fonte: {r.source}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center justify-between sm:gap-4">
                  <div>
                    <p className="text-lg font-bold text-white">
                      {currency(r.price)}
                    </p>
                    <p className="text-xs text-gray-500">{r.unit}</p>
                  </div>

                  <div className="flex">
                    <button
                      onClick={() => edit(r)}
                      className="rounded-lg p-2 text-gray-400 hover:text-white"
                      title="Editar"
                    >
                      <Pencil size={16} />
                    </button>

                    <button
                      onClick={() => void remove(r)}
                      className="rounded-lg p-2 text-gray-400 hover:text-rose-300"
                      title="Excluir"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-sm text-amber-200/80">
        A média é apenas aritmética e pode misturar unidades/serviços distintos.
        As referências são inseridas manualmente, não representam pesquisa
        automática nem garantia de preço praticado. Compare escopo, qualidade,
        prazo, local e unidade antes de usar como parâmetro.
      </p>
    </div>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-gray-300">{label}</span>
      {children}
    </label>
  )
}

function Metric({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <p className="text-sm text-gray-400">{label}</p>
      <p className="mt-2 text-xl font-bold text-white">{value}</p>
    </div>
  )
}
