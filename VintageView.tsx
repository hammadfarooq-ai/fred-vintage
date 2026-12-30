import { useBridge, useData, usePanelState, usePublish, type PanelRef } from '@jaspers-ai/sdk'
import { useState } from 'react'
import { seriesId, toPublish } from './published.ts'
import type { SearchAnswer, VintagesAnswer } from './sources.ts'
import { asOfProblem, readAnswer, sourceLink, todayText, type Cell } from './vintages.ts'
import './styles.css'

const TERMS = 'https://fred.stlouisfed.org/docs/api/terms_of_use.html'

export function VintageView({ panel }: { panel: PanelRef }) {
  // The panel's state holds only which series and which day. Figures are never written to it.
  const [series, setSeries] = usePanelState(panel, 'series', '')
  const [asOf, setAsOf] = usePanelState(panel, 'asOf', '')
  usePublish(panel, { ...toPublish(series, asOf) })

  return (
    <main className="fv">
      <Search onChoose={setSeries} />
      {/* The keys give each box a fresh start when the assistant changes the state. */}
      <div className="fv-line">
        <TextBox key={`s:${series}`} label="Series ID" value={series} onEnter={setSeries} />
        <TextBox key={`d:${asOf}`} label="As of (YYYY-MM-DD)" value={asOf} onEnter={setAsOf} />
      </div>
      <Vintages series={series} asOf={asOf} />
      <Notice />
    </main>
  )
}

/** A text box that hands its text over on Enter or on the button: a form never submits in this frame. */
function TextBox(props: { label: string; value?: string; button?: string; onEnter: (text: string) => void }) {
  const [text, setText] = useState(props.value ?? '')
  const enter = () => props.onEnter(text.trim())
  return (
    <span className="fv-box">
      <label>
        {props.label}{' '}
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') enter()
          }}
        />
      </label>
      <button type="button" onClick={enter}>
        {props.button ?? 'Set'}
      </button>
    </span>
  )
}

function Link({ url, children }: { url: string; children: string }) {
  const bridge = useBridge()
  return (
    <button type="button" className="fv-link" onClick={() => void bridge.openLink(url)}>
      {children}
    </button>
  )
}

function Search({ onChoose }: { onChoose: (id: string) => void }) {
  const [words, setWords] = useState('')
  // An empty source name keeps the hook idle until there is something to search for.
  const { text, error, loading } = useData(words ? 'fred-vintage/search' : '', { words })
  const { answer, problem } = readAnswer<SearchAnswer>(text)
  return (
    <section>
      <TextBox label="Search FRED series" button="Search" onEnter={setWords} />
      {loading && <p className="fv-note">Searching…</p>}
      {(error || problem) && <p className="fv-note fv-error">{error ?? problem}</p>}
      {answer && (
        <div className="fv-scroll fv-results">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Units</th>
                <th>Frequency</th>
              </tr>
            </thead>
            <tbody>
              {answer.series.map((one) => (
                <tr key={one.id}>
                  <td>
                    <button type="button" className="fv-link" onClick={() => onChoose(one.id)}>
                      {one.id}
                    </button>
                  </td>
                  <td>{one.title}</td>
                  <td>{one.units}</td>
                  <td>{one.frequency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Vintages({ series, asOf }: { series: string; asOf: string }) {
  const id = seriesId(series)
  const wrong = series && !id ? 'This is not a FRED series ID.' : asOf ? asOfProblem(asOf, todayText()) : null
  const ready = id !== null && asOf !== '' && wrong === null
  const { text, error, loading } = useData(ready ? 'fred-vintage/vintages' : '', { series: id ?? '', asOf })
  const { answer, problem } = readAnswer<VintagesAnswer>(text)

  if (wrong) return <p className="fv-note fv-error">{wrong}</p>
  if (!ready) return <p className="fv-note">Choose a series and a past date.</p>
  if (error || problem) return <p className="fv-note fv-error">{error ?? problem}</p>
  if (loading || !answer) return <p className="fv-note">Loading…</p>
  const { series: info, rows, copyrightNotes } = answer
  return (
    <section>
      <h1>{info.title}</h1>
      <p className="fv-note">
        {info.id} · {info.units} · {info.frequency}. The units are today's. Older vintages can use other units or
        another base year.
      </p>
      {copyrightNotes !== null && (
        <div className="fv-warning" role="note">
          <strong>Copyright warning.</strong> The notes of this series mention copyright. Its owner may limit how you
          can use it. The notes say:
          <p>{copyrightNotes}</p>
        </div>
      )}
      <div className="fv-scroll">
        <table>
          <thead>
            <tr>
              <th>Observation</th>
              <th>Earliest release on record</th>
              <th>As of {answer.asOf}</th>
              <th>Today</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.date}>
                <td>{row.date}</td>
                <Figure cell={row.earliest} series={info.id} date={row.date} />
                <Figure cell={row.asOf} series={info.id} date={row.date} />
                <Figure cell={row.today} series={info.id} date={row.date} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** A figure, or the reason there is none, with its evidence under it. */
function Figure({ cell, series, date }: { cell: Cell; series: string; date: string }) {
  return (
    <td>
      {cell.kind === 'figure' ? <span className="fv-figure">{cell.value}</span> : <em>{cell.reason}</em>}
      <small>
        {series}, observation {date}
        <br />
        {cell.vintage ? `vintage ${cell.vintage}` : 'no vintage'}, <Link url={sourceLink(series)}>source: ALFRED</Link>
      </small>
    </td>
  )
}

function Notice() {
  return (
    <footer className="fv-note">
      This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.{' '}
      <Link url={TERMS}>FRED® API Terms of Use</Link>. By using this plugin, you agree to be bound by these terms.
    </footer>
  )
}
