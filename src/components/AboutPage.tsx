const SOURCES = [
  {
    label: 'Team names, colors & logos',
    name: 'nflverse/nflverse-pbp (teams_colors_logos.csv)',
    href: 'https://github.com/nflverse/nflverse-pbp/blob/master/teams_colors_logos.csv',
  },
  {
    label: 'Schedules & scores',
    name: 'nflverse/nfldata (games.csv)',
    href: 'https://github.com/nflverse/nfldata',
  },
  {
    label: 'Team & player stats, injury reports',
    name: 'nflverse/nflverse-data (stats_team, stats_player, injuries)',
    href: 'https://github.com/nflverse/nflverse-data/releases',
  },
  {
    label: 'Fantasy projections, analyst outlooks & headlines',
    name: 'ESPN Fantasy / ESPN.com (public feeds)',
    href: 'https://fantasy.espn.com/football/',
  },
  {
    label: 'Project source code',
    name: 'charbobyrne/NFLVisuals',
    href: 'https://github.com/charbobyrne/NFLVisuals',
  },
]

export function AboutPage() {
  return (
    <section className="panel about">
      <h2>About</h2>
      <p>
        This website is an independent, noncommercial portfolio project developed for educational and informational
        purposes. It is not affiliated with, endorsed by, or sponsored by the National Football League (NFL) or any of
        its member teams. All team names, logos, and trademarks belong to their respective owners and are displayed
        solely for identification and informational purposes.
      </p>

      <h3>Data sources</h3>
      <ul className="sources">
        {SOURCES.map((s) => (
          <li key={s.href}>
            <span className="muted">{s.label}:</span>{' '}
            <a href={s.href} target="_blank" rel="noreferrer">
              {s.name}
            </a>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Data is pulled from nflverse by <code>npm run update-data</code>; the banner at the top of every page shows when
        it was last refreshed. Thanks to the nflverse project for making NFL data openly available.
      </p>
    </section>
  )
}
