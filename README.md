# fred-vintage

A plugin for [Jaspers Terminal](https://jsprai.com/terminal). This is a first version.

Economic figures are often revised after they are published. If you look up an old month today, you see today's figure, not the one people had at the time. This plugin shows what was known on a day you choose.

For about 12 observations of one FRED series, it shows three figures side by side:

- **Earliest release on record**: the oldest figure the archive holds.
- **As of your date**: the figure that was current on that day.
- **Today**: the current figure.

Under each figure it shows the series ID, the observation date, the vintage date and a link to the source. The vintage date is the day that figure appeared in the archive.

This is a personal, unpaid project by Hammad Farooq. AI helped write the code.

## Example, with made-up numbers

EXAMPLE1 is not a real series. Say its figure for January 2020 was released as 100 on 2020-02-10, then revised to 101 on 2020-03-10 and to 102 on 2020-04-10.

| As of date | Earliest release on record | As of that date | Today |
| --- | --- | --- | --- |
| 2020-03-20 | 100 | 101 | 102 |
| 2020-03-09 | 100 | 100 | 102 |
| 2020-02-09 | 100 | Not known yet | 102 |

When there is no figure, the plugin gives the reason. It never puts a later figure in the gap.

| Message | Meaning |
| --- | --- |
| No archived record for this date | Your date is before the first archived date of the series. |
| Not known yet | The figure was first released after your date. |
| Missing in source | FRED has the observation, but marks its value as missing. |
| No figure on record for this date | Anything else. |

## Install

You need Jaspers Terminal 0.14.15 or newer. Older versions may ignore the setting that stops the app from storing FRED data. **Settings > About** shows your version.

1. Copy this folder to `~/Jaspers/plugins/fred-vintage`. The folder name must stay `fred-vintage`.
2. Open **Settings > Plugins** in Jaspers Terminal. The plugin should show as Ready.
3. Ask the assistant: "Open the FRED vintages view". The assistant needs a language model, which you set up in the app.

There is no `npm install` step for using the plugin.

## Get a FRED API key

Each user needs their own free key.

1. Create an account at [fred.stlouisfed.org](https://fred.stlouisfed.org).
2. Request a key at [fredaccount.stlouisfed.org/apikeys](https://fredaccount.stlouisfed.org/apikeys).
3. Type it into Jaspers Terminal when it asks, or in **Settings > Plugins**.

The app keeps the key in the system's keychain. The plugin's code never sees it.

## Use

1. Search by words and choose a series, or type a series ID.
2. Type a past date as YYYY-MM-DD and press Enter.

## Limits

- It works in whole days. It does not know the time of day a figure was released.
- "Earliest release on record" may not be the first figure ever published. The archive of a series can start later than the series.
- The title, units and frequency are today's. Older vintages can use other units or another base year, so a difference between columns is not always a revision.
- It shows about 12 observations, ending at your date.
- FRED is reported to allow at most 2000 vintage dates in one request. A series with more, such as many daily series, gives a message and no table.
- It needs an internet connection, and it keeps no copy of the data.
- The assistant is not given the figures. It is told only the series ID and the date.
- It has no charts, forecasts or alerts, and it is not investment advice.

## FRED terms

This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. [FRED® API Terms of Use](https://fred.stlouisfed.org/docs/api/terms_of_use.html)

By using this plugin, you agree to be bound by the FRED® API Terms of Use. They do not allow storing FRED data or using it to develop or train AI. Some series belong to other owners. The plugin shows a warning when a series' notes mention copyright, and you need the owner's permission for anything beyond personal use.

## Development

You need Node 22.18 or newer.

```sh
npm install
npm run typecheck
npm test
```

The tests use made-up data and a fake `fetch`. They never contact FRED.

| File | What it does |
| --- | --- |
| `vintages.ts` | The logic: which figure was known on a day |
| `sources.ts` | The requests to FRED |
| `published.ts` | What the view tells the app: series ID and date only |
| `VintageView.tsx`, `styles.css` | The view |
| `plugin.tsx` | Declares the plugin |

## License

[MIT](LICENSE). Copyright (c) 2026 Hammad Farooq.

Parts of this plugin are based on the [feed-table template](https://github.com/JaspersAI/terminal/tree/main/docs/templates/feed-table) of Jaspers Terminal, which is also under the MIT License. The permission notice in [LICENSE](LICENSE) applies to those parts too, with this copyright line:

Copyright (c) 2026 Jaspers Inc.
