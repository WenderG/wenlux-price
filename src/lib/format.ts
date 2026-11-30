/**
 * Utilitários de formatação e conversão compartilhados por todos os módulos.
 * Sem dependências de React ou do banco: podem ser testados isoladamente.
 */

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function currency(value: number): string {
  return BRL.format(Number.isFinite(value) ? value : 0)
}

/** Arredonda para centavos (evita acúmulo de erro de ponto flutuante em valores monetários). */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Data local no formato AAAA-MM-DD.
 * Atenção: `toISOString()` usa UTC e, no Brasil (UTC-3), devolve o DIA SEGUINTE
 * depois das 21h — por isso nunca deve ser usado para datas de calendário.
 */
export function localDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Mês local no formato AAAA-MM. */
export function localMonth(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

/** Formata AAAA-MM-DD como dd/mm/aaaa. Valores ausentes ou inválidos não quebram a tela. */
export function dateLabel(value?: string | null): string {
  if (!value) return '—'
  const parsed = new Date(`${value}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('pt-BR')
}

/** `true` se a data (AAAA-MM-DD) pertence ao mês (AAAA-MM). Tolera registros sem data. */
export function inMonth(date: string | undefined | null, month: string): boolean {
  return typeof date === 'string' && date.startsWith(month)
}

/** Valida uma data de calendário AAAA-MM-DD (rejeita 2026-02-31, por exemplo). */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/**
 * Converte texto digitado em número, aceitando o padrão brasileiro.
 * Retorna `null` quando há texto mas ele não é um número válido
 * (o chamador decide se mostra erro) e `0` para campo vazio.
 *
 *   "1.234,56" -> 1234.56   "3.000" -> 3000   "1,5" -> 1.5
 *   "0.75"     -> 0.75      "6%"    -> 6      "R$ 80,00" -> 80
 */
export function tryParseDecimal(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, '').replace(/^R\$/i, '').replace(/%$/, '')
  if (!s) return 0

  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')

  if (lastComma > -1 && lastDot > -1) {
    // Os dois separadores: o último é o decimal; o outro é separador de milhar.
    s = lastComma > lastDot
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '')
  } else if (lastComma > -1) {
    if (s.indexOf(',') !== lastComma) return null // mais de uma vírgula
    s = s.replace(',', '.')
  } else if (lastDot > -1 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '') // "3.000" / "1.234.567": milhar no padrão brasileiro
  }

  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const parsed = Number(s)
  return Number.isFinite(parsed) ? parsed : null
}

/** Como `tryParseDecimal`, mas devolve 0 para texto inválido. */
export function parseDecimal(raw: string): number {
  return tryParseDecimal(raw) ?? 0
}

/**
 * Aceita somente links http(s). Qualquer outro esquema (javascript:, data:, file:…)
 * é descartado. Endereços sem esquema recebem https://.
 */
export function safeHttpUrl(input?: string | null): string | null {
  const value = (input ?? '').trim()
  if (!value) return null
  // Já tem esquema?  (ex.: "javascript:alert(1)", "mailto:x") -> só http/https passam.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]*:\d+(\/|$)/.test(value)
  const candidate = hasScheme ? value : `https://${value}`
  try {
    const url = new URL(candidate)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
