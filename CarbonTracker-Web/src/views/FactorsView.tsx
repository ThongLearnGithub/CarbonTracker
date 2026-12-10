import { useState } from 'react'
import { Bike, BusFront, Car, Edit3, Footprints, Leaf, Plus, RotateCcw, TrainFront, Trash2 } from 'lucide-react'
import type { EmissionFactor } from '../api'
import { formatNumber, sortRows } from '../format'
import { usePaged, useSort } from '../hooks'
import { DEFAULT_MODES, type Loaded, type Nav } from '../types'
import { Button, EmptyState, ErrorState, LoadingRows, PanelHeading, Pagination, SearchField, SortHeader, type Source } from '../ui'

export function ModeIcon({ mode, size = 16 }: { mode: string; size?: number }) {
  const lower = mode.toLowerCase()
  if (lower.includes('bus')) return <BusFront size={size} />
  if (lower.includes('bicycle') || lower.includes('bike') || lower.includes('motor')) return <Bike size={size} />
  if (lower.includes('walk')) return <Footprints size={size} />
  if (lower.includes('metro') || lower.includes('train') || lower.includes('rail')) return <TrainFront size={size} />
  return <Car size={size} />
}

type Column = 'mode' | 'factor' | 'source'

export default function FactorsView({
  data,
  source,
  nav,
  reload,
}: {
  data: Loaded<EmissionFactor[]>
  source: Source
  nav: Nav
  reload: () => void
}) {
  const [search, setSearch] = useState('')
  const { sort, toggle } = useSort<Column>('mode')
  const factors = data.status === 'loading' ? [] : (data.value ?? [])
  const query = search.trim().toLowerCase()
  const filtered = sortRows(
    factors.filter((factor) => factor.mode.toLowerCase().includes(query)),
    sort,
    (factor, column) => (column === 'mode' ? factor.mode : column === 'factor' ? factor.factor : factor.source),
  )
  const { rows, pager, reset } = usePaged(filtered)

  return (
    <section className="content-card">
      <PanelHeading
        eyebrow="Configuration"
        title="Emission Factors"
        description="kg CO₂ per km for each transport mode. The backend uses them to compute CO₂ and credits for new trips."
        source={source}
        actions={
          <>
            <SearchField
              value={search}
              placeholder="Search transport modes…"
              onChange={(next) => {
                setSearch(next)
                reset()
              }}
            />
            <Button onClick={() => nav.dialog({ type: 'factor' })}>
              <Plus size={17} /> Add factor
            </Button>
          </>
        }
      />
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
                  <SortHeader label="Transport mode" column="mode" sort={sort} onSort={toggle} />
                  <SortHeader label="Emission factor" column="factor" sort={sort} onSort={toggle} align="right" />
                  <th>Unit</th>
                  <SortHeader label="Source" column="source" sort={sort} onSort={toggle} />
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((factor) => (
                  <tr key={factor.mode} className="clickable-row" title="Click to edit" onClick={() => nav.dialog({ type: 'factor', factor })}>
                    <td>
                      <span className="transport-mode">
                        <i>
                          <ModeIcon mode={factor.mode} />
                        </i>
                        {factor.mode}
                      </span>
                    </td>
                    <td className="align-right">
                      <strong>{formatNumber(factor.factor, 4)}</strong>
                    </td>
                    <td className="muted-cell">{factor.unit}</td>
                    <td>
                      <span className={`role-tag ${factor.source === 'custom' ? 'custom' : 'muted'}`}>
                        {factor.source === 'custom' ? 'Custom' : 'Built-in'}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                        <button type="button" title="Edit" aria-label={`Edit ${factor.mode}`} onClick={() => nav.dialog({ type: 'factor', factor })}>
                          <Edit3 size={16} />
                        </button>
                        <button
                          type="button"
                          className="delete"
                          disabled={factor.source === 'default'}
                          title={factor.source === 'default' ? 'Built-in factors cannot be deleted; edit to override the value' : 'Delete or reset'}
                          aria-label={`Delete ${factor.mode}`}
                          onClick={() => nav.dialog({ type: 'delete-factor', factor })}
                        >
                          {DEFAULT_MODES.has(factor.mode) ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <EmptyState
              icon={<Leaf size={27} />}
              title="No emission factors found"
              text="Try another search or add a factor."
              action={
                <Button onClick={() => nav.dialog({ type: 'factor' })}>
                  <Plus size={16} /> Add factor
                </Button>
              }
            />
          )}
          <Pagination {...pager} />
        </>
      )}
    </section>
  )
}

