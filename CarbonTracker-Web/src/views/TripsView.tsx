import { useMemo, useState } from 'react'
import { Car } from 'lucide-react'
import type { AdminTrip } from '../api'
import { downloadCsv, formatDate, formatNumber, sortRows } from '../format'
import { usePaged, useSort } from '../hooks'
import type { Filter, Loaded, Nav } from '../types'
import {
  Button,
  EmptyState,
  ErrorState,
  ExportButton,
  LoadingRows,
  PanelHeading,
  Pagination,
  SearchField,
  SelectField,
  SortHeader,
  type Source,
  UserLink,
} from '../ui'
import { ModeIcon } from './FactorsView'

const dayBefore = (date: Date, days: number) => {
  const day = new Date(date)
  day.setDate(day.getDate() - days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

type Column = 'date' | 'user' | 'distance' | 'mode' | 'emitted' | 'saved' | 'credits'

const value = (trip: AdminTrip, column: Column): string | number => {
  switch (column) {
    case 'date':
      return `${trip.date}-${String(trip.id).padStart(9, '0')}`
    case 'user':
      return trip.user_name
    case 'distance':
      return trip.distance_km
    case 'mode':
      return trip.transport_modes.join(' + ')
    case 'emitted':
      return trip.co2_emitted_kg
    case 'saved':
      return trip.co2_saved_kg
    case 'credits':
      return trip.credits
  }
}

export default function TripsView({
  data,
  source,
  nav,
  filter,
  reload,
}: {
  data: Loaded<AdminTrip[]>
  source: Source
  nav: Nav
  filter: Filter
  reload: () => void
}) {
  const [search, setSearch] = useState(filter.query ?? '')
  const [mode, setMode] = useState(filter.mode ?? 'all')
  const [period, setPeriod] = useState('all')
  const [today] = useState(() => new Date())
  const { sort, toggle } = useSort<Column>('date', 'desc')
  const trips = useMemo(() => (data.status === 'loading' ? [] : (data.value ?? [])), [data])
  const modes = useMemo(() => [...new Set(trips.flatMap((trip) => trip.transport_modes))].sort(), [trips])

  const query = search.trim().toLowerCase()
  const since = period === 'all' ? '' : dayBefore(today, Number(period))
  const filtered = sortRows(
    trips.filter(
      (trip) =>
        `${trip.user_name} ${trip.user_email}`.toLowerCase().includes(query) &&
        (mode === 'all' || trip.transport_modes.includes(mode)) &&
        trip.date >= since,
    ),
    sort,
    value,
  )
  const { rows, pager, reset } = usePaged(filtered)
  const totals = filtered.reduce(
    (sum, trip) => ({ km: sum.km + trip.distance_km, saved: sum.saved + trip.co2_saved_kg, credits: sum.credits + trip.credits }),
    { km: 0, saved: 0, credits: 0 },
  )

  return (
    <section className="content-card">
      <PanelHeading
        eyebrow="Mobility"
        title="Trip Overview"
        description="Trips logged in the mobile app, with the CO₂ and credits computed by the backend. Click a row for details."
        source={source}
        actions={
          <>
            <SearchField
              value={search}
              placeholder="Search by user…"
              onChange={(next) => {
                setSearch(next)
                reset()
              }}
            />
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'trips.csv',
                  ['ID', 'Date', 'User', 'Email', 'Distance (km)', 'Modes', 'CO2 emitted (kg)', 'CO2 saved (kg)', 'Credits'],
                  filtered.map((t) => [t.id, t.date, t.user_name, t.user_email, t.distance_km, t.transport_modes.join(' + '), t.co2_emitted_kg, t.co2_saved_kg, t.credits]),
                )
              }
            />
          </>
        }
      />
      <div className="toolbar">
        <SelectField
          label="Filter by transport mode"
          value={mode}
          onChange={(next) => {
            setMode(next)
            reset()
          }}
        >
          <option value="all">All modes</option>
          {modes.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Filter by date"
          value={period}
          onChange={(next) => {
            setPeriod(next)
            reset()
          }}
        >
          <option value="all">Any date</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
        </SelectField>
        <span className="toolbar-summary">
          <b>{formatNumber(filtered.length)}</b> trips · <b>{formatNumber(totals.km, 1)}</b> km · <b>{formatNumber(totals.saved, 1)}</b> kg CO₂
          saved · <b>{formatNumber(totals.credits)}</b> credits
        </span>
      </div>
      {data.status === 'loading' ? (
        <LoadingRows />
      ) : data.status === 'error' && !data.value ? (
        <ErrorState message={data.error} onRetry={reload} />
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <SortHeader label="Date" column="date" sort={sort} onSort={toggle} />
                  <SortHeader label="User" column="user" sort={sort} onSort={toggle} />
                  <SortHeader label="Distance (km)" column="distance" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Mode" column="mode" sort={sort} onSort={toggle} />
                  <SortHeader label="CO₂ emitted (kg)" column="emitted" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="CO₂ saved (kg)" column="saved" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Credits" column="credits" sort={sort} onSort={toggle} align="right" />
                </tr>
              </thead>
              <tbody>
                {rows.map((trip) => (
                  <tr key={trip.id} className="clickable-row" onClick={() => nav.openTrip(trip.id)}>
                    <td className="muted-cell">{formatDate(trip.date)}</td>
                    <td>
                      <UserLink id={trip.user_id} name={trip.user_name} onOpen={nav.openUser} />
                    </td>
                    <td className="align-right">
                      <strong>{formatNumber(trip.distance_km, 2)}</strong>
                    </td>
                    <td>
                      <span className="mode-list">
                        {trip.transport_modes.map((item) => (
                          <button
                            type="button"
                            key={item}
                            className="mode-pill"
                            title={`Show only ${item} trips`}
                            onClick={(event) => {
                              event.stopPropagation()
                              setMode(item)
                              reset()
                            }}
                          >
                            <ModeIcon mode={item} size={13} /> {item}
                          </button>
                        ))}
                      </span>
                    </td>
                    <td className={`align-right ${trip.co2_emitted_kg === 0 ? 'zero-emission' : ''}`}>{formatNumber(trip.co2_emitted_kg, 2)}</td>
                    <td className="align-right">{formatNumber(trip.co2_saved_kg, 2)}</td>
                    <td className="align-right">
                      <strong className={trip.credits > 0 ? 'credits-earned' : 'muted-cell'}>+{formatNumber(trip.credits)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <EmptyState
              icon={<Car size={27} />}
              title={trips.length === 0 ? 'No trips yet' : 'No trips found'}
              text={trips.length === 0 ? 'Trips appear when users log them in the mobile app.' : 'Try another user, mode or date.'}
              action={
                trips.length > 0 && (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setSearch('')
                      setMode('all')
                      setPeriod('all')
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          )}
          <Pagination {...pager} />
        </>
      )}
    </section>
  )
}
