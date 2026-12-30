import { definePlugin, defineView } from '@jaspers-ai/sdk'
import { z } from 'zod'
import { VintageView } from './VintageView.tsx'
import { sources } from './sources.ts'

export default definePlugin({
  id: 'fred-vintage',
  secrets: { apikey: { label: 'FRED API key' } },
  sources,
  views: {
    vintages: defineView(VintageView, {
      title: 'FRED vintages',
      state: z.object({
        series: z.string().max(64).default('').describe('The FRED series ID to show.'),
        asOf: z.string().max(10).default('').describe('A past day, as YYYY-MM-DD.'),
      }),
      // Only which series and which day. The assistant is never given a figure.
      output: z.object({ series: z.string().nullable(), asOf: z.string().nullable() }),
      instructions:
        'Shows what was known about one FRED series on a past day. Set state.series to a FRED series ID and state.asOf to a past date, YYYY-MM-DD. The figures are for the user to read in the view; they are not given to you, so do not state or guess any.',
      renders: [sources.search, sources.vintages],
      summarize: (_state, output) =>
        `FRED vintages: ${output.series ?? 'no series chosen'}, as of ${output.asOf ?? 'no date chosen'}`,
    }),
  },
})
