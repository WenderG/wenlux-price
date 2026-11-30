import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCsv, csvCell } from './csv.ts'

test('csvCell neutraliza injeção de fórmula em textos', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","clique")'), `"'=HYPERLINK(""http://x"",""clique"")"`)
  assert.equal(csvCell('+55 11 99999'), `"'+55 11 99999"`)
  assert.equal(csvCell('-cmd|calc'), `"'-cmd|calc"`)
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`)
})

test('csvCell: texto comum e aspas', () => {
  assert.equal(csvCell('Cliente "VIP"'), '"Cliente ""VIP"""')
  assert.equal(csvCell(null), '""')
  assert.equal(csvCell(undefined), '""')
})

test('csvCell: números usam vírgula decimal (Excel pt-BR) e negativos continuam números', () => {
  assert.equal(csvCell(1234.5), '"1234,5"')
  assert.equal(csvCell(-10), '"-10"')
  assert.equal(csvCell(Number.NaN), '""')
})

test('buildCsv: BOM, separador ; e quebra CRLF', () => {
  const csv = buildCsv([['a', 'b'], ['c', 1.5]])
  assert.equal(csv, '\uFEFF"a";"b"\r\n"c";"1,5"')
})
