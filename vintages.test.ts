// All data here is made up. EXAMPLE1 is not a real series.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MISSING,
  NOT_KNOWN_YET,
  NO_ARCHIVE,
  NO_FIGURE,
  asOfProblem,
  buildTable,
  isDate,
  mentionsCopyright,
  observationWindow,
  readAnswer,
  todayText,
  type VintageRow,
} from './vintages.ts'

const FIRST_ARCHIVED = '2020-01-10'

/** Made up: the figure for January 2020, revised twice. */
const REVISED: VintageRow[] = [
  { date: '2020-01-01', realtime_start: '2020-02-10', realtime_end: '2020-03-09', value: '100' },
  { date: '2020-01-01', realtime_start: '2020-03-10', realtime_end: '2020-04-09', value: '101' },
  { date: '2020-01-01', realtime_start: '2020-04-10', realtime_end: '9999-12-31', value: '102' },
]

function onlyRow(rows: VintageRow[], asOf: string) {
  const table = buildTable(rows, asOf, FIRST_ARCHIVED)
  assert.equal(table.length, 1)
  return table[0]!
}

test('a figure first released after the date is "Not known yet", with no later figure in its place', () => {
  const row = onlyRow(REVISED, '2020-02-09')
  assert.deepEqual(row.asOf, { kind: 'none', reason: NOT_KNOWN_YET, vintage: null })
  assert.equal(JSON.stringify(row.asOf).includes('10'), false)
})

test('a date before the archive begins has no archived record', () => {
  assert.deepEqual(onlyRow(REVISED, '2020-01-09').asOf, { kind: 'none', reason: NO_ARCHIVE, vintage: null })
  // The first archived day itself is inside the archive.
  assert.deepEqual(onlyRow(REVISED, '2020-01-10').asOf, { kind: 'none', reason: NOT_KNOWN_YET, vintage: null })
})

test('a revised figure shows three different values in the right columns', () => {
  // Reversed, to show that the order FRED sends rows in does not matter.
  const row = onlyRow([...REVISED].reverse(), '2020-03-20')
  assert.deepEqual(row, {
    date: '2020-01-01',
    earliest: { kind: 'figure', value: '100', vintage: '2020-02-10' },
    asOf: { kind: 'figure', value: '101', vintage: '2020-03-10' },
    today: { kind: 'figure', value: '102', vintage: '2020-04-10' },
  })
})

test('the revision date uses the new figure and the day before uses the old one', () => {
  assert.deepEqual(onlyRow(REVISED, '2020-03-10').asOf, { kind: 'figure', value: '101', vintage: '2020-03-10' })
  assert.deepEqual(onlyRow(REVISED, '2020-03-09').asOf, { kind: 'figure', value: '100', vintage: '2020-02-10' })
})

test('"." is missing, never zero', () => {
  const rows = [{ date: '2020-01-01', realtime_start: '2020-02-10', realtime_end: '9999-12-31', value: '.' }]
  const row = onlyRow(rows, '2020-03-01')
  const missing = { kind: 'none', reason: MISSING, vintage: '2020-02-10' }
  assert.deepEqual([row.earliest, row.asOf, row.today], [missing, missing, missing])
})

test('a real zero stays a figure', () => {
  const rows = [{ date: '2020-01-01', realtime_start: '2020-02-10', realtime_end: '9999-12-31', value: '0' }]
  assert.deepEqual(onlyRow(rows, '2020-03-01').asOf, { kind: 'figure', value: '0', vintage: '2020-02-10' })
})

test('a gap between vintages, or a figure withdrawn since, is never filled', () => {
  const rows = [REVISED[0]!, { ...REVISED[1]!, realtime_start: '2020-03-20' }]
  const row = onlyRow(rows, '2020-03-15')
  assert.deepEqual(row.asOf, { kind: 'none', reason: NO_FIGURE, vintage: null })
  assert.deepEqual(row.today, { kind: 'none', reason: NO_FIGURE, vintage: null })
})

test('the table is newest first and holds at most 12 observations', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({
    ...REVISED[2]!,
    date: `2020-01-${String(i + 1).padStart(2, '0')}`,
  }))
  const table = buildTable(rows, '2020-05-01', FIRST_ARCHIVED)
  assert.equal(table.length, 12)
  assert.equal(table[0]!.date, '2020-01-14')
  assert.equal(table[11]!.date, '2020-01-03')
})

test('dates: only real past days are accepted', () => {
  assert.equal(isDate('2024-02-29'), true)
  for (const bad of ['2023-02-29', '2020-13-01', '2020-1-1', '2020-00-10', '', 'yesterday']) {
    assert.equal(isDate(bad), false, bad)
  }
  const today = '2020-06-15'
  assert.equal(asOfProblem('2020-06-14', today), null)
  assert.match(asOfProblem('2020-06-16', today)!, /future/)
  assert.match(asOfProblem('2020-06-15', today)!, /today/)
  assert.match(asOfProblem('1776-07-03', today)!, /1776-07-04/)
  assert.match(asOfProblem('2020-02-30', today)!, /YYYY-MM-DD/)
  assert.equal(todayText(new Date(2020, 0, 5)), '2020-01-05')
})

test('the window covers about 12 observations and never goes past the "as of" date', () => {
  assert.deepEqual(observationWindow('2020-06-15', 'M', '2025-01-01'), { start: '2019-07-01', end: '2020-06-15' })
  assert.deepEqual(observationWindow('2020-06-15', 'Q', '2025-01-01'), { start: '2017-06-01', end: '2020-06-15' })
  assert.deepEqual(observationWindow('2020-03-05', 'D', '2025-01-01'), { start: '2020-02-17', end: '2020-03-05' })
  assert.deepEqual(observationWindow('2020-06-15', 'A', '2025-01-01'), { start: '2008-06-01', end: '2020-06-15' })
  // A series that ended earlier.
  assert.deepEqual(observationWindow('2020-06-15', 'M', '2010-12-01'), { start: '2010-01-01', end: '2010-12-01' })
})

test('copyright is found in any letter case', () => {
  assert.equal(mentionsCopyright('COPYRIGHT, made-up owner'), true)
  assert.equal(mentionsCopyright('Copyright 2020'), true)
  assert.equal(mentionsCopyright('Made-up public notes'), false)
})

test('an answer that is not JSON gives a clear problem', () => {
  assert.deepEqual(readAnswer(undefined), { answer: null, problem: null })
  assert.deepEqual(readAnswer('{"a":1}'), { answer: { a: 1 }, problem: null })
  assert.match(readAnswer('not json').problem!, /could not be read/)
})
