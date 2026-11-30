import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  inMonth, isValidIsoDate, localDate, localMonth, parseDecimal, round2, safeHttpUrl, tryParseDecimal,
} from './format.ts'

test('parseDecimal: padrão brasileiro (regressão: "3.000" virava 3 e "1.234,56" virava 0)', () => {
  assert.equal(parseDecimal('3.000'), 3000)
  assert.equal(parseDecimal('1.234,56'), 1234.56)
  assert.equal(parseDecimal('1.234.567'), 1234567)
  assert.equal(parseDecimal('1,5'), 1.5)
  assert.equal(parseDecimal('80,00'), 80)
  assert.equal(parseDecimal('R$ 80,00'), 80)
  assert.equal(parseDecimal('6%'), 6)
})

test('parseDecimal: ponto decimal e formato en-US', () => {
  assert.equal(parseDecimal('0.75'), 0.75)
  assert.equal(parseDecimal('3.5'), 3.5)
  assert.equal(parseDecimal('1,234.56'), 1234.56)
  assert.equal(parseDecimal('-5'), -5)
})

test('tryParseDecimal: vazio = 0; lixo = null (para validar em vez de salvar 0 em silêncio)', () => {
  assert.equal(tryParseDecimal(''), 0)
  assert.equal(tryParseDecimal('   '), 0)
  assert.equal(tryParseDecimal('abc'), null)
  assert.equal(tryParseDecimal('12abc'), null)
  assert.equal(tryParseDecimal('1,2,3'), null)
  assert.equal(parseDecimal('abc'), 0)
})

test('localDate/localMonth usam o calendário local, não UTC', () => {
  // 30/11/2026 23:30 no horário local: em UTC-3 o toISOString já seria dezembro.
  const lateNight = new Date(2026, 10, 30, 23, 30)
  assert.equal(localDate(lateNight), '2026-11-30')
  assert.equal(localMonth(lateNight), '2026-11')
})

test('inMonth tolera registros sem data (backup corrompido)', () => {
  assert.equal(inMonth('2026-11-03', '2026-11'), true)
  assert.equal(inMonth('2026-10-03', '2026-11'), false)
  assert.equal(inMonth(undefined, '2026-11'), false)
  assert.equal(inMonth(null, '2026-11'), false)
})

test('isValidIsoDate', () => {
  assert.equal(isValidIsoDate('2026-02-28'), true)
  assert.equal(isValidIsoDate('2026-02-31'), false)
  assert.equal(isValidIsoDate('2026-2-3'), false)
  assert.equal(isValidIsoDate(20260101), false)
})

test('round2', () => {
  assert.equal(round2(1.005), 1.01)
  assert.equal(round2(2.345678), 2.35)
  assert.equal(round2(10), 10)
})

test('safeHttpUrl só aceita http/https', () => {
  assert.equal(safeHttpUrl('https://exemplo.com/a'), 'https://exemplo.com/a')
  assert.equal(safeHttpUrl('exemplo.com/anuncio'), 'https://exemplo.com/anuncio')
  assert.equal(safeHttpUrl('localhost:3000'), 'https://localhost:3000/')
  assert.equal(safeHttpUrl('javascript:alert(1)'), null)
  assert.equal(safeHttpUrl('JaVaScRiPt:alert(1)'), null)
  assert.equal(safeHttpUrl('data:text/html,<script>1</script>'), null)
  assert.equal(safeHttpUrl('file:///etc/passwd'), null)
  assert.equal(safeHttpUrl('(11) 99999-0000'), null)
  assert.equal(safeHttpUrl(''), null)
})
