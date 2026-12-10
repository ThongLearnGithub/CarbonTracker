import { useState } from 'react'
import { ArrowRight, Gift, RefreshCw } from 'lucide-react'
import type { AdminOverview } from '../api'
import { capitalize, colorOfCategory, compact, formatNumber, niceMax } from '../format'
import type { Loaded, Nav } from '../types'
import { ErrorState, LoadingRows, SourceChip, type Source } from '../ui'
import { ModeIcon } from './FactorsView'

export type HealthState =
  | { status: 'checking' }
  | { status: 'live'; latencyMs: number; checkedAt: Date }
  | { status: 'offline'; checkedAt: Date }

type Month = AdminOverview['monthly'][number]

function LineChart({ months, selected, onSelect }: { months: Month[]; selected: number; onSelect: (index: number) => void }) {
  const values = months.map((m) => m.co2_saved_kg)
  const max = niceMax(values)
  const points = values.map((value, index) => ({
    x: (560 / Math.max(1, values.length - 1)) * index,
    y: 190 - (value / max) * 180,
  }))
  const path = points
    .map((point, index) => {
      if (index === 0) return `M${point.x} ${point.y}`
      const previous = points[index - 1]
      const midX = (previous.x + point.x) / 2
      return `C${midX} ${previous.y} ${midX} ${point.y} ${point.x} ${point.y}`
    })
    .join(' ')

  return (
    <div className="line-chart">
      <div className="chart-y">
        {[1, 0.75, 0.5, 0.25, 0].map((fraction) => (
          <span key={fraction}>{compact(max * fraction)}</span>
        ))}
      </div>
      <svg viewBox="0 0 560 210" preserveAspectRatio="none" role="img" aria-label="CO2 saved per month">
        <defs>
          <linearGradient id="greenArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4caf50" stopOpacity=".22" />
            <stop offset="100%" stopColor="#4caf50" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[10, 55, 100, 145, 190].map((y) => (
          <line className="grid-line" x1="0" x2="560" y1={y} y2={y} key={y} />
        ))}
        {points.length > 1 && <path d={`${path} L560 210 L0 210Z`} fill="url(#greenArea)" />}
        <path className="chart-line" d={path} />
      </svg>
      {/* HTML hit areas: SVG circles would be stretched by preserveAspectRatio="none". */}
      <div className="chart-hits">
        {months.map((month, index) => (
          <button
            type="button"
            key={month.label}
            className={index === selected ? 'selected' : ''}
            style={{ left: `${(points[index].x / 560) * 100}%`, top: `${(points[index].y / 210) * 100}%` }}
            title={`${month.label}: ${formatNumber(month.co2_saved_kg, 1)} kg CO₂ saved`}
            aria-label={`${month.label}: ${formatNumber(month.co2_saved_kg, 1)} kg CO₂ saved`}
            onClick={() => onSelect(index)}
          />
        ))}
      </div>
      <div className="chart-x">
        {months.map((month, index) => (
          <button type="button" key={month.label} className={index === selected ? 'selected' : ''} onClick={() => onSelect(index)}>
            {month.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function BarChart({ months, selected, onSelect }: { months: Month[]; selected: number; onSelect: (index: number) => void }) {
  const max = niceMax(months.map((m) => m.credits_issued))
  return (
    <div className="bar-chart">
      {months.map((month, index) => (
        <button
          type="button"
          key={month.label}
          className={index === selected ? 'selected' : ''}
          title={`${month.label}: ${formatNumber(month.credits_issued)} credits issued`}
          onClick={() => onSelect(index)}
        >
          <span>{compact(month.credits_issued)}</span>
          <i style={{ height: `${Math.max(2, (month.credits_issued / max) * 100)}%` }} />
          <small>{month.label}</small>
        </button>
      ))}
    </div>
  )
}

function conicGradient(slices: { color: string; share: number }[]) {
  if (slices.length === 0) return '#edf1ee'
  let start = 0
  const stops = slices.map((slice) => {
    const end = start + slice.share
    const stop = `${slice.color} ${start}% ${end}%`
    start = end
    return stop
  })
  return `conic-gradient(${stops.join(', ')})`
}

export default function AnalyticsView({
  data,
  source,
  health,
  nav,
  reload,
  recheck,
}: {
  data: Loaded<AdminOverview>
  source: Source
  health: HealthState
  nav: Nav
  reload: () => void
  recheck: () => void
}) {
  const [selected, setSelected] = useState(-1)
  if (data.status === 'loading') return <LoadingRows />
  if (data.status === 'error' && !data.value) return <ErrorState message={data.error} onRetry={reload} />
  const overview = data.value!
  const months = overview.monthly
  const index = selected >= 0 && selected < months.length ? selected : months.length - 1
  const month = months[index]

  const totalRedeemed = overview.voucher_categories.reduce((sum, item) => sum + item.count, 0)
  const slices = overview.voucher_categories.map((item, i) => ({
    ...item,
    color: colorOfCategory(item.category, i),
    share: totalRedeemed ? (item.count / totalRedeemed) * 100 : 0,
  }))
  const maxModeTrips = Math.max(1, ...overview.modes.map((m) => m.trips))
  const activeShare = overview.total_users ? (overview.active_users / overview.total_users) * 100 : 0
  const healthLabel = health.status === 'live' ? 'Backend healthy' : health.status === 'checking' ? 'Checking…' : 'Backend unavailable'

  return (
    <section className="analytics-grid">
      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">
              Environmental impact <SourceChip source={source} />
            </span>
            <h2>CO₂ Saved per Month</h2>
          </div>
          <span className="chart-unit">kg CO₂</span>
        </div>
        <LineChart months={months} selected={index} onSelect={setSelected} />
      </article>

      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">
              Rewards <SourceChip source={source} />
            </span>
            <h2>Credits Issued per Month</h2>
          </div>
          <span className="chart-unit">credits from trips</span>
        </div>
        <BarChart months={months} selected={index} onSelect={setSelected} />
      </article>

      {month && (
        <article className="chart-card month-detail">
          <div>
            <span className="eyebrow">Selected month · click a point or bar to change</span>
            <h2>{month.label}</h2>
          </div>
          <button type="button" className="stat clickable" onClick={() => nav.go('trips')}>
            <span>Trips</span>
            <b>{formatNumber(month.trips)}</b>
          </button>
          <div className="stat">
            <span>CO₂ saved</span>
            <b className="green">{formatNumber(month.co2_saved_kg, 1)} kg</b>
          </div>
          <div className="stat">
            <span>Credits issued</span>
            <b>{formatNumber(month.credits_issued)}</b>
          </div>
        </article>
      )}

      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">
              Redemptions <SourceChip source={source} />
            </span>
            <h2>Voucher Categories</h2>
          </div>
          <button type="button" className="button ghost" onClick={() => nav.go('redemptions')}>
            View all <ArrowRight size={14} />
          </button>
        </div>
        <div className="donut-layout">
          <button
            type="button"
            className="donut"
            style={{ background: conicGradient(slices) }}
            title="Open the redemption history"
            onClick={() => nav.go('redemptions')}
          >
            <div>
              <Gift size={19} />
              <strong>{formatNumber(overview.vouchers_redeemed)}</strong>
              <span>Redeemed</span>
            </div>
          </button>
          <div className="donut-legend">
            {slices.length === 0 && <p className="muted-cell">No redemptions yet.</p>}
            {slices.map((slice) => (
              <button
                type="button"
                key={slice.category}
                title={`Show ${slice.category} redemptions`}
                onClick={() => nav.go('redemptions', { category: slice.category })}
              >
                <i style={{ background: slice.color }} />
                <span>{capitalize(slice.category)}</span>
                <strong>
                  {formatNumber(slice.share, 0)}% <em>({slice.count})</em>
                </strong>
              </button>
            ))}
          </div>
        </div>
      </article>

      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">
              Mobility <SourceChip source={source} />
            </span>
            <h2>Trips by Transport Mode</h2>
          </div>
          <span className="chart-unit">{formatNumber(overview.total_trips)} trips</span>
        </div>
        <div className="mode-bars">
          {overview.modes.length === 0 && <p className="muted-cell">No trips yet.</p>}
          {overview.modes.map((item) => (
            <button type="button" key={item.mode} title={`Show ${item.mode} trips`} onClick={() => nav.go('trips', { mode: item.mode })}>
              <span>
                <ModeIcon mode={item.mode} size={14} /> {item.mode}
                <strong>{formatNumber(item.trips)}</strong>
              </span>
              <i>
                <em style={{ width: `${(item.trips / maxModeTrips) * 100}%` }} />
              </i>
            </button>
          ))}
        </div>
      </article>

      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">
              Credit flow <SourceChip source={source} />
            </span>
            <h2>Where Credits Go</h2>
          </div>
        </div>
        <div className="flow-list">
          <button type="button" onClick={() => nav.go('trips')}>
            <span>Earned from trips</span>
            <b className="green">+{formatNumber(overview.credits_issued)}</b>
          </button>
          <button type="button" onClick={() => nav.go('redemptions')}>
            <span>Spent on vouchers</span>
            <b className="red">−{formatNumber(overview.credits_redeemed)}</b>
          </button>
          <button type="button" onClick={() => nav.go('users')}>
            <span>Manual admin adjustments (net)</span>
            <b>{overview.credits_adjusted > 0 ? '+' : ''}{formatNumber(overview.credits_adjusted)}</b>
          </button>
          <div className="flow-total">
            <span>In users' wallets</span>
            <b>{formatNumber(overview.credits_issued - overview.credits_redeemed + overview.credits_adjusted)}</b>
          </div>
        </div>
      </article>

      <article className="chart-card">
        <div className="chart-head">
          <div>
            <span className="eyebrow">Monitoring</span>
            <h2>System Health</h2>
          </div>
          <span className={`live-status ${health.status === 'live' ? '' : 'unavailable'}`}>
            <i /> {healthLabel}
          </span>
        </div>
        <div className="health-list">
          <button type="button" onClick={() => nav.go('users', { status: 'active' })} title="Show active accounts">
            <span>
              Active accounts
              <strong>
                {formatNumber(activeShare, 1)}% ({formatNumber(overview.active_users)} of {formatNumber(overview.total_users)})
              </strong>
            </span>
            <i>
              <em style={{ width: `${activeShare}%` }} />
            </i>
          </button>
          <div>
            <span>
              API response time
              <strong>{health.status === 'live' ? `${health.latencyMs} ms` : '—'}</strong>
            </span>
            <i>
              <em style={{ width: `${health.status === 'live' ? Math.max(5, 100 - health.latencyMs / 5) : 0}%` }} />
            </i>
          </div>
          <div>
            <span>
              CO₂ emitted by logged trips
              <strong>{formatNumber(overview.co2_emitted_kg, 1)} kg</strong>
            </span>
            <i>
              <em
                style={{
                  width: `${overview.co2_emitted_kg + overview.co2_saved_kg > 0 ? (overview.co2_emitted_kg / (overview.co2_emitted_kg + overview.co2_saved_kg)) * 100 : 0}%`,
                }}
              />
            </i>
          </div>
        </div>
        <button type="button" className="button quiet" onClick={recheck}>
          <RefreshCw size={14} /> Check again
          {health.status !== 'checking' && <small>· last {health.checkedAt.toLocaleTimeString()}</small>}
        </button>
      </article>
    </section>
  )
}
