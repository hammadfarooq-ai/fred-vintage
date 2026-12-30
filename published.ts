import { isDate } from './vintages.ts'

/** What the view tells the app about itself. Never a figure: only which series and which day. */
export interface Published {
  series: string | null
  asOf: string | null
}

const SERIES_ID = /^[A-Z0-9_]{1,64}$/

/** The series ID in FRED's own form, or null when the text cannot be one. */
export function seriesId(text: string): string | null {
  const id = text.trim().toUpperCase()
  return SERIES_ID.test(id) ? id : null
}

/** Builds the published object field by field, so nothing else can slip in. */
export function toPublish(series: string, asOf: string): Published {
  return { series: seriesId(series), asOf: isDate(asOf) ? asOf : null }
}
