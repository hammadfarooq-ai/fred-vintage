// All data here is made up. EXAMPLE1 is not a real series.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toPublish } from './published.ts'

test('the published object holds only the series ID and the date', () => {
  assert.deepEqual(toPublish('example1', '2020-03-20'), { series: 'EXAMPLE1', asOf: '2020-03-20' })
  assert.deepEqual(Object.keys(toPublish('EXAMPLE1', '2020-03-20')), ['series', 'asOf'])
})

test('text that is not a series ID or a date is not published', () => {
  assert.deepEqual(toPublish('', ''), { series: null, asOf: null })
  assert.deepEqual(toPublish('the figure is 100.5', '101'), { series: null, asOf: null })
})
