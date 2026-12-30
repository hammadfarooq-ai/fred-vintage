// Pure logic: no network, no React, no app. It turns the rows FRED sends into a table that says
// what was known on a chosen day. Dates are YYYY-MM-DD text and are compared as text, which sorts
// them correctly and avoids time zone surprises.

/** FRED writes this as realtime_end for a figure that is still current. */
export const STILL_CURRENT = '9999-12-31'
/** The earliest date FRED accepts. */
export const EARLIEST_DATE = '1776-07-04'
/** How many observations the table shows. */
export const MAX_OBSERVATIONS = 12

export const NO_ARCHIVE = 'No archived record for this date'
export const NOT_KNOWN_YET = 'Not known yet'
export const MISSING = 'Missing in source'
export const NO_FIGURE = 'No figure on record for this date'

export type Reason = typeof NO_ARCHIVE | typeof NOT_KNOWN_YET | typeof MISSING | typeof NO_FIGURE

/** One row from FRED: `value` was the figure for `date` from realtime_start to realtime_end, both included. */
export interface VintageRow {
  realtime_start: string
  realtime_end: string
  date: string
  value: string
}

/** One cell of the table: a figure, or an honest reason why there is none. Values stay text, exactly as sent. */
export type Cell =
  | { kind: 'figure'; value: string; vintage: string }
  | { kind: 'none'; reason: Reason; vintage: string | null }

export interface TableRow {
  date: string
  earliest: Cell
  asOf: Cell
  today: Cell
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** True for a real calendar date written YYYY-MM-DD. */
export function isDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = month === 2 && leap ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)
  return day >= 1 && day <= days
}

/** Today's date on this computer, as text. */
export function todayText(now: Date = new Date()): string {
  const pad = (n: number, width: number) => String(n).padStart(width, '0')
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`
}

/** Why an "as of" date cannot be used, or null when it can. It has to be before today. */
export function asOfProblem(asOf: string, today: string): string | null {
  if (!isDate(asOf)) return 'Enter the "as of" date as YYYY-MM-DD.'
  if (asOf > today) return 'The "as of" date is in the future. Choose a day in the past.'
  if (asOf === today) return 'The "as of" date is today. Choose a day in the past.'
  if (asOf < EARLIEST_DATE) return `FRED accepts no date before ${EARLIEST_DATE}.`
  return null
}

function cellOf(row: VintageRow | undefined, reasonWhenAbsent: Reason): Cell {
  if (!row) return { kind: 'none', reason: reasonWhenAbsent, vintage: null }
  if (row.value.trim() === '.') return { kind: 'none', reason: MISSING, vintage: row.realtime_start }
  return { kind: 'figure', value: row.value, vintage: row.realtime_start }
}

/** Why no row covers the "as of" date. A later figure is never used in its place. */
function reasonForNoRow(asOf: string, firstArchived: string, earliest: VintageRow): Reason {
  if (asOf < firstArchived) return NO_ARCHIVE
  if (earliest.realtime_start > asOf) return NOT_KNOWN_YET
  return NO_FIGURE
}

/**
 * The table, newest observation first.
 * `firstArchived` is the date of the first vintage FRED holds for the whole series.
 */
export function buildTable(rows: VintageRow[], asOf: string, firstArchived: string): TableRow[] {
  const byDate = new Map<string, VintageRow[]>()
  for (const row of rows) {
    const group = byDate.get(row.date)
    if (group) group.push(row)
    else byDate.set(row.date, [row])
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, MAX_OBSERVATIONS)
    .map(([date, group]) => {
      const earliest = group.reduce((best, row) => (row.realtime_start < best.realtime_start ? row : best))
      const known = group.find((row) => row.realtime_start <= asOf && asOf <= row.realtime_end)
      const current = group.find((row) => row.realtime_end === STILL_CURRENT)
      return {
        date,
        earliest: cellOf(earliest, NO_FIGURE),
        asOf: cellOf(known, reasonForNoRow(asOf, firstArchived, earliest)),
        today: cellOf(current, NO_FIGURE),
      }
    })
}

/** The first day of the month that is `months` before the month of `date`. */
function monthsBefore(date: string, months: number): string {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - months
  const year = String(Math.floor(index / 12)).padStart(4, '0')
  return `${year}-${String((index % 12) + 1).padStart(2, '0')}-01`
}

function daysBefore(date: string, days: number): string {
  const time = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) - days)
  return new Date(time).toISOString().slice(0, 10)
}

/**
 * The first and last observation dates to ask for: about 12 observations, ending at the "as of"
 * date, or at the series' last observation when that is earlier.
 */
export function observationWindow(
  asOf: string,
  frequency: string,
  lastObservation: string,
): { start: string; end: string } {
  const end = isDate(lastObservation) && lastObservation < asOf ? lastObservation : asOf
  const starts: Record<string, () => string> = {
    D: () => daysBefore(end, 17),
    W: () => daysBefore(end, 7 * 12),
    BW: () => daysBefore(end, 14 * 12),
    M: () => monthsBefore(end, 11),
    Q: () => monthsBefore(end, 3 * 12),
    SA: () => monthsBefore(end, 6 * 12),
  }
  const start = (starts[frequency] ?? (() => monthsBefore(end, 12 * 12)))()
  return { start: start < EARLIEST_DATE ? EARLIEST_DATE : start, end }
}

/** FRED marks series owned by others with the word "copyright" in their notes. */
export function mentionsCopyright(notes: string): boolean {
  return notes.toLowerCase().includes('copyright')
}

/** The series page on ALFRED, FRED's archive of vintages. */
export function sourceLink(series: string): string {
  return `https://alfred.stlouisfed.org/series?seid=${encodeURIComponent(series)}`
}

/** Reads the JSON text a noStore source gives a view. */
export function readAnswer<T>(text: string | undefined): { answer: T | null; problem: string | null } {
  if (text === undefined) return { answer: null, problem: null }
  try {
    return { answer: JSON.parse(text) as T, problem: null }
  } catch {
    return { answer: null, problem: 'The answer could not be read. Try again.' }
  }
}
