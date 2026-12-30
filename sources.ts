import { defineSource, type BackendContext } from '@jaspers-ai/sdk'
import { z } from 'zod'
import { seriesId } from './published.ts'
import {
  EARLIEST_DATE,
  STILL_CURRENT,
  asOfProblem,
  buildTable,
  mentionsCopyright,
  observationWindow,
  todayText,
  type TableRow,
} from './vintages.ts'

const HOST = 'api.stlouisfed.org'
const MAX_RESULTS = 20

// FRED's terms forbid storing its data. noStore keeps answers out of the app's cache and database,
// internal keeps them from the assistant, and viewer makes each person use their own key.
// The types in SDK 0.8.0 on npm do not list noStore and scope yet, although the app reads them, so
// they are spread into each source: TypeScript would refuse them written in place.
const POLICY = { hosts: [HOST], noStore: true, internal: true, scope: 'viewer' }

export const messages = {
  noKey: 'The FRED API key is not set. Add it in Settings > Plugins.',
  badKey: 'FRED did not accept the API key. Check it in Settings > Plugins.',
  unreachable: 'FRED could not be reached. Check the internet connection and try again.',
  badId: 'FRED has no series with this ID. Check the ID or search by words.',
  tooManyVintages:
    'This series has too many vintages for one request. Daily series often do. Try a monthly or quarterly series.',
  tooManyRequests: 'FRED is limiting requests right now. Wait a minute and try again.',
  fredDown: 'FRED has a problem right now. Try again later.',
  refused: 'FRED refused the request.',
  unreadable: 'FRED sent an answer this plugin cannot read.',
  incomplete: 'FRED sent only part of the answer, so nothing is shown.',
  noWords: 'Type one or more words to search for.',
  noResults: 'No series found for these words.',
  noVintages: 'FRED has no archived vintages for this series.',
  noObservations: 'FRED has no observations for this series in the period up to this date.',
}

export interface SeriesInfo {
  id: string
  title: string
  units: string
  frequency: string
}

export interface SearchAnswer {
  series: SeriesInfo[]
}

export interface VintagesAnswer {
  series: SeriesInfo
  asOf: string
  /** The series' notes, given only when they mention copyright, so the owner's notice is shown. */
  copyrightNotes: string | null
  rows: TableRow[]
}

const seriesList = z.object({
  seriess: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      units: z.string(),
      frequency: z.string(),
      frequency_short: z.string(),
      observation_end: z.string(),
      notes: z.string().optional(),
    }),
  ),
})
const vintageDates = z.object({ vintage_dates: z.array(z.string()) })
const observations = z.object({
  count: z.number(),
  observations: z.array(
    z.object({ realtime_start: z.string(), realtime_end: z.string(), date: z.string(), value: z.string() }),
  ),
})

/** A clear message for a refusal. FRED's own words are read but never repeated. */
function refusal(status: number, body: string): string {
  const words = body.toLowerCase()
  if (status === 429) return messages.tooManyRequests
  if (status >= 500) return messages.fredDown
  if (words.includes('api_key')) return messages.badKey
  if (words.includes('vintage')) return messages.tooManyVintages
  if (status === 404 || words.includes('does not exist') || words.includes('series_id')) return messages.badId
  return messages.refused
}

/**
 * One request to FRED. Errors are replaced, not passed on, because an error from the network layer
 * can contain the request address, and the address contains the key.
 */
async function askFred<T>(
  ctx: BackendContext,
  path: string,
  params: Record<string, string>,
  shape: z.ZodType<T>,
): Promise<T> {
  // Single quotes: the app fills the key in. This code never sees it.
  const query = new URLSearchParams({ ...params, file_type: 'json', api_key: '${secret:apikey}' })
  let ok: boolean
  let status: number
  let body: string
  try {
    const response = await ctx.fetch(`https://${HOST}/fred/${path}?${query}`)
    ok = response.ok
    status = response.status
    body = await response.text()
  } catch (error) {
    const words = error instanceof Error ? error.message : ''
    throw new Error(words.includes('set_secret') ? messages.noKey : messages.unreachable)
  }
  if (!ok) throw new Error(refusal(status, body))
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    throw new Error(messages.unreadable)
  }
  const checked = shape.safeParse(json)
  if (!checked.success) throw new Error(messages.unreadable)
  return checked.data
}

const search = defineSource({
  ...POLICY,
  description: 'FRED series that match some words: ID, title, units and frequency. Up to 20.',
  input: z.object({ words: z.string() }),
  async run({ words }, ctx): Promise<SearchAnswer> {
    const text = words.trim()
    if (!text) throw new Error(messages.noWords)
    const params = { search_text: text, limit: String(MAX_RESULTS) }
    const { seriess } = await askFred(ctx, 'series/search', params, seriesList)
    if (seriess.length === 0) throw new Error(messages.noResults)
    return {
      series: seriess
        .slice(0, MAX_RESULTS)
        .map(({ id, title, units, frequency }) => ({ id, title, units, frequency })),
    }
  },
})

const vintages = defineSource({
  ...POLICY,
  description: 'About 12 observations of one FRED series: earliest release on record, as of a past day, and today.',
  input: z.object({ series: z.string(), asOf: z.string() }),
  async run({ series, asOf }, ctx): Promise<VintagesAnswer> {
    const problem = asOfProblem(asOf, todayText())
    if (problem) throw new Error(problem)
    const id = seriesId(series)
    if (!id) throw new Error(messages.badId)

    // All vintages, not only today's.
    const allTime = { realtime_start: EARLIEST_DATE, realtime_end: STILL_CURRENT }
    const [{ seriess }, { vintage_dates }] = await Promise.all([
      askFred(ctx, 'series', { series_id: id }, seriesList),
      askFred(
        ctx,
        'series/vintagedates',
        { series_id: id, ...allTime, sort_order: 'asc', limit: '1' },
        vintageDates,
      ),
    ])
    const info = seriess[0]
    if (!info) throw new Error(messages.badId)
    const firstArchived = vintage_dates[0]
    if (!firstArchived) throw new Error(messages.noVintages)

    const window = observationWindow(asOf, info.frequency_short, info.observation_end)
    const answer = await askFred(
      ctx,
      'series/observations',
      {
        series_id: id,
        ...allTime,
        output_type: '1',
        observation_start: window.start,
        observation_end: window.end,
      },
      observations,
    )
    if (answer.observations.length === 0) throw new Error(messages.noObservations)
    if (answer.count > answer.observations.length) throw new Error(messages.incomplete)

    const notes = info.notes ?? ''
    return {
      series: { id: info.id, title: info.title, units: info.units, frequency: info.frequency },
      asOf,
      copyrightNotes: mentionsCopyright(notes) ? notes : null,
      rows: buildTable(answer.observations, asOf, firstArchived),
    }
  },
})

/** Every source the plugin has. The policy test reads this list. */
export const sources = { search, vintages }
