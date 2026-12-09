import { DEVLOG, ML_BACKTEST, type DevTab } from '../data/devlog'
import { usePlayModel } from '../lib/coachesMind'
import { dateCT } from '../lib/time'

const day = (d: string) => dateCT(`${d}T12:00:00`, { month: 'short', day: 'numeric', year: 'numeric' })
const TAB_LABEL: Record<DevTab, string> = {
  home: 'Home',
  gameday: 'Game Day',
  fantasy: 'Fantasy & News',
  pickem: 'Pick’em',
  facts: 'NFL Facts',
  clinching: 'Clinching',
  bracket: 'Interactive Bracket',
}

/** Changes to the site: a spotlight on the play-prediction model, then recent updates. */
export function DevLog({ go }: { go: (tab: DevTab) => void }) {
  const model = usePlayModel()
  const bt = model?.backtest
  return (
    <div className="devlog">
      <section className="panel dl-spotlight">
        <div className="dl-kicker">Spotlight · Machine learning</div>
        <h2>Coaches Mind learned to call plays</h2>
        <p>
          Coaches Mind used to predict the next play from a lookup table: what NFL offenses called in the same down, distance, field
          position and game state. It now runs <b>gradient-boosted decision trees</b> trained on three seasons of NFL play-by-play, built
          into the site’s data update and run right in your browser.
        </p>
        <ul className="dl-points">
          <li>
            <b>Three models in a chain:</b> go for it, punt or kick on 4th down; then pass or run; then deep or short. A win-probability
            model feeds all three.
          </li>
          <li>
            <b>What they read:</b> down, distance, kicking range, score, clock, win probability, the betting line and wind; each team’s
            play-calling habits and what’s been working for it; the defense’s weak spot; the QB in the game; which regulars are likely out;
            and how the game has gone so far.
          </li>
          <li>
            <b>Tested honestly:</b> trained only on earlier seasons, then scored on every 2026 play through Week 13 it had never seen, using
            only what was known before each snap.
          </li>
        </ul>
        <div className="dl-table-wrap">
          <table className="dl-table">
            <thead>
              <tr>
                <th>Situation</th>
                <th>Plays</th>
                <th>Old</th>
                <th>New</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {ML_BACKTEST.map((r) => (
                <tr key={r.label} className={r.label === 'All plays' ? 'dl-total' : ''}>
                  <td>{r.label}</td>
                  <td className="muted">{r.plays.toLocaleString()}</td>
                  <td>{r.old.toFixed(1)}%</td>
                  <td>
                    <b>{r.now.toFixed(1)}%</b>
                  </td>
                  <td className="dl-up">+{(r.now - r.old).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Share of plays where the most likely predicted call (run, pass, punt, field goal, kneel or spike) was the call made. “Old” is the
          original situation table, “New” the model now live. Backtest of Dec 8, 2026.
          {bt &&
            ` The model retrains with every data update; latest check (${bt.season} weeks ${bt.weeks}): ${Math.round(bt.acc * 1000) / 10}% of calls, ${Math.round(bt.fourthAcc * 1000) / 10}% on 4th down.`}
        </p>
        <button onClick={() => go('gameday')}>Try it in Game Day ›</button>
      </section>

      <section className="panel">
        <h2>Recent updates</h2>
        <ol className="dl-list">
          {DEVLOG.map((e) => (
            <li key={e.date + e.title}>
              <div className="dl-meta">
                <span className="muted small">{day(e.date)}</span>
                {e.tag && <span className={`dl-tag ${e.tag.toLowerCase()}`}>{e.tag}</span>}
              </div>
              <div>
                <b className="dl-title">{e.title}</b>
                <p className="small">{e.text}</p>
                {e.tab && (
                  <button className="link-btn small" onClick={() => go(e.tab!)}>
                    Open {TAB_LABEL[e.tab]} ›
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
