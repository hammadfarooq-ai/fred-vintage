// All data here is made up. EXAMPLE1 is not a real series. The fetch is a fake: no network is used.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMcpSource, type BackendContext, type SourceDef } from '@jaspers-ai/sdk'
import { messages, sources, type SearchAnswer, type VintagesAnswer } from './sources.ts'

type Reply = { status?: number; body: unknown }
type Replies = Record<string, Reply | Error>

const SERIES = {
  id: 'EXAMPLE1',
  title: 'Made-up series',
  units: 'Made-up units',
  frequency: 'Monthly',
  frequency_short: 'M',
  observation_end: '2020-06-01',
  notes: 'Made-up notes.',
}
const OBSERVATIONS = [
  { date: '2020-01-01', realtime_start: '2020-02-10', realtime_end: '2020-03-09', value: '100' },
  { date: '2020-01-01', realtime_start: '2020-03-10', realtime_end: '2020-04-09', value: '101' },
  { date: '2020-01-01', realtime_start: '2020-04-10', realtime_end: '9999-12-31', value: '102' },
]
const GOOD: Replies = {
  series: { body: { seriess: [SERIES] } },
  'series/vintagedates': { body: { vintage_dates: ['2020-01-10'] } },
  'series/observations': { body: { count: 3, observations: OBSERVATIONS } },
}
const ARGS = { series: 'example1', asOf: '2020-03-20' }

/** A context whose fetch answers from `replies` by path, and remembers what was asked. */
function fake(replies: Replies) {
  const asked: URL[] = []
  const fetch = async (input: string | URL | Request) => {
    const url = new URL(String(input))
    asked.push(url)
    const reply = replies[url.pathname.replace('/fred/', '')]
    if (!reply) throw new Error(`no made-up reply for ${url.pathname}`)
    if (reply instanceof Error) throw reply
    const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body)
    return new Response(body, { status: reply.status ?? 200 })
  }
  return { ctx: { fetch } as unknown as BackendContext, asked }
}

function run(source: SourceDef, args: unknown, ctx: BackendContext): Promise<unknown> {
  assert.ok(!isMcpSource(source))
  return source.run(source.input.parse(args), ctx)
}

async function failure(source: SourceDef, args: unknown, replies: Replies): Promise<string> {
  try {
    await run(source, args, fake(replies).ctx)
  } catch (error) {
    // The whole error is searched, its stack and cause too, not only the message.
    const all = [(error as Error).message, String((error as Error).stack), String((error as Error).cause)].join('\n')
    assert.doesNotMatch(all, /https?:|stlouisfed|api_key|secret:/)
    return (error as Error).message
  }
  assert.fail('expected a failure')
}

test('every source keeps nothing, is hidden from the assistant, and runs for the viewer', () => {
  assert.deepEqual(Object.keys(sources).sort(), ['search', 'vintages'])
  for (const source of Object.values(sources)) {
    // Read as a plain record, because the SDK's types on npm do not list every flag yet.
    const flags = { ...source } as Record<string, unknown>
    assert.equal(flags['noStore'], true)
    assert.equal(flags['internal'], true)
    assert.equal(flags['scope'], 'viewer')
    assert.deepEqual(flags['hosts'], ['api.stlouisfed.org'])
  }
})

test('search gives up to 20 series with ID, title, units and frequency', async () => {
  const seriess = Array.from({ length: 25 }, (_, i) => ({ ...SERIES, id: `EXAMPLE${i + 1}` }))
  const { ctx, asked } = fake({ 'series/search': { body: { seriess } } })
  const answer = (await run(sources.search, { words: ' made up ' }, ctx)) as SearchAnswer
  assert.equal(answer.series.length, 20)
  assert.deepEqual(answer.series[0], {
    id: 'EXAMPLE1',
    title: 'Made-up series',
    units: 'Made-up units',
    frequency: 'Monthly',
  })
  assert.equal(asked[0]!.searchParams.get('search_text'), 'made up')
  assert.equal(asked[0]!.searchParams.get('limit'), '20')
})

test('vintages gives the three figures and asks FRED for every vintage in the window', async () => {
  const { ctx, asked } = fake(GOOD)
  const answer = (await run(sources.vintages, ARGS, ctx)) as VintagesAnswer
  assert.deepEqual(answer.rows, [
    {
      date: '2020-01-01',
      earliest: { kind: 'figure', value: '100', vintage: '2020-02-10' },
      asOf: { kind: 'figure', value: '101', vintage: '2020-03-10' },
      today: { kind: 'figure', value: '102', vintage: '2020-04-10' },
    },
  ])
  assert.equal(answer.copyrightNotes, null)
  const query = Object.fromEntries(asked.at(-1)!.searchParams)
  assert.deepEqual(query, {
    series_id: 'EXAMPLE1',
    realtime_start: '1776-07-04',
    realtime_end: '9999-12-31',
    output_type: '1',
    observation_start: '2019-04-01',
    observation_end: '2020-03-20',
    file_type: 'json',
    // The placeholder, not a key: only the app can fill it in.
    api_key: '${secret:apikey}',
  })
})

test('the notes are passed on only when they mention copyright', async () => {
  const notes = 'COPYRIGHT, made-up owner.'
  const { ctx } = fake({ ...GOOD, series: { body: { seriess: [{ ...SERIES, notes }] } } })
  const answer = (await run(sources.vintages, ARGS, ctx)) as VintagesAnswer
  assert.equal(answer.copyrightNotes, notes)
})

test('a future date is refused before anything is asked', async () => {
  const { ctx, asked } = fake(GOOD)
  await assert.rejects(run(sources.vintages, { ...ARGS, asOf: '9998-01-01' }, ctx), /future/)
  assert.equal(asked.length, 0)
})

test('a bad ID gives a clear message', async () => {
  const refused = { status: 400, body: { error_code: 400, error_message: 'Bad Request.  The series does not exist.' } }
  assert.equal(await failure(sources.vintages, ARGS, { ...GOOD, series: refused }), messages.badId)
  assert.equal(await failure(sources.vintages, { ...ARGS, series: 'not an id!' }, GOOD), messages.badId)
})

test('a failed request gives a clear message without the address', async () => {
  const at = (reply: Reply | Error) => failure(sources.vintages, ARGS, { ...GOOD, 'series/observations': reply })
  const leaky = new Error('failed: https://api.stlouisfed.org/fred/series?api_key=made-up')
  assert.equal(await at(leaky), messages.unreachable)
  assert.equal(await at(new Error('fred-vintage needs its apikey: set_secret')), messages.noKey)
  assert.equal(await at({ status: 429, body: 'https://api.stlouisfed.org' }), messages.tooManyRequests)
  assert.equal(await at({ status: 500, body: 'https://api.stlouisfed.org' }), messages.fredDown)
  assert.equal(await at({ status: 400, body: 'The value for variable api_key is not registered.' }), messages.badKey)
  // The wording users of the fredapi library reported for daily series (mortada/fredapi pull request 52).
  const tooMany = 'Bad Request. This exceeds the maximum number of vintage dates allowed (2000).'
  const refused = { status: 400, body: { error_code: 400, error_message: tooMany } }
  assert.equal(await at(refused), messages.tooManyVintages)
  assert.equal(await at({ status: 400, body: 'Something else.' }), messages.refused)
})

test('an empty, partial or unreadable answer gives a clear message', async () => {
  const at = (path: string, body: unknown) => failure(sources.vintages, ARGS, { ...GOOD, [path]: { body } })
  assert.equal(await at('series', { seriess: [] }), messages.badId)
  assert.equal(await at('series/vintagedates', { vintage_dates: [] }), messages.noVintages)
  assert.equal(await at('series/observations', { count: 0, observations: [] }), messages.noObservations)
  assert.equal(await at('series/observations', { count: 9, observations: OBSERVATIONS }), messages.incomplete)
  assert.equal(await at('series/observations', '<html>https://api.stlouisfed.org</html>'), messages.unreadable)
  assert.equal(await at('series/observations', {}), messages.unreadable)
  const search = (body: unknown) => failure(sources.search, { words: 'made up' }, { 'series/search': { body } })
  assert.equal(await search({ seriess: [] }), messages.noResults)
  assert.equal(await failure(sources.search, { words: '  ' }, {}), messages.noWords)
})
