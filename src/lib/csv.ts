/**
 * Geração segura de CSV para Excel/LibreOffice (pt-BR: separador ";" e decimal ",").
 */

const FORMULA_START = /^[=+\-@\t\r]/

/**
 * Protege contra "CSV injection": textos que começam com = + - @ seriam
 * executados como fórmula pelo Excel/LibreOffice. O apóstrofo força texto.
 * Números não são alterados (valores negativos legítimos continuam números).
 */
export function csvCell(value: unknown): string {
  let text: string
  if (typeof value === 'number') {
    text = Number.isFinite(value) ? String(value).replace('.', ',') : ''
  } else {
    text = String(value ?? '')
    if (FORMULA_START.test(text)) text = `'${text}`
  }
  return `"${text.replaceAll('"', '""')}"`
}

export function buildCsv(rows: unknown[][]): string {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n')
}

export function downloadBlob(content: BlobPart, mime: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsv(rows: unknown[][], filename: string): void {
  downloadBlob(buildCsv(rows), 'text/csv;charset=utf-8', filename)
}
