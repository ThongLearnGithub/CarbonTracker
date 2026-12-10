import { useState } from 'react'
import { Archive, ArchiveRestore, Edit3, Gift, Plus, Store, TimerOff, TimerReset } from 'lucide-react'
import type { AdminVoucher, Merchant } from '../api'
import { capitalize, colorOfCategory, downloadCsv, formatNumber, sortRows } from '../format'
import { usePaged, useSort } from '../hooks'
import { voucherState, type Filter, type Loaded, type Nav, type VoucherState } from '../types'
import {
  Button,
  EmptyState,
  ErrorState,
  ExportButton,
  LoadingRows,
  PanelHeading,
  Pagination,
  SearchField,
  Segmented,
  SelectField,
  SortHeader,
  type Source,
} from '../ui'

type Column = 'title' | 'merchant' | 'category' | 'credits' | 'redeemed' | 'spent' | 'availability' | 'state'

const value = (voucher: AdminVoucher, column: Column): string | number => {
  switch (column) {
    case 'title':
      return voucher.title
    case 'merchant':
      return voucher.merchant_code ?? ''
    case 'category':
      return voucher.category ?? ''
    case 'credits':
      return voucher.credits
    case 'redeemed':
      return voucher.redemption_count
    case 'spent':
      return voucher.credits_spent
    case 'availability':
      return voucher.expires_at ?? '9999'
    case 'state':
      return voucherState(voucher)
  }
}

/** Merchant code + name, or a dash for Carbon Tracker's own rewards. */
export function MerchantTag({
  code,
  name,
  onClick,
}: {
  code: string | null
  name: string | null
  onClick?: () => void
}) {
  if (!code) return <span className="muted-cell" title="Carbon Tracker reward (no merchant)">—</span>
  const content = (
    <>
      <span className="merchant-code">{code}</span>
      <small>{name}</small>
    </>
  )
  return onClick ? (
    <button
      type="button"
      className="merchant-tag link"
      title={`Show ${name ?? code} only`}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {content}
    </button>
  ) : (
    <span className="merchant-tag">{content}</span>
  )
}

const stateLabels: Record<VoucherState, string> = { available: 'Available', expired: 'Expired', archived: 'Archived' }

export function VoucherStatePill({ voucher }: { voucher: AdminVoucher }) {
  const state = voucherState(voucher)
  return (
    <span className={`state-pill ${state}`}>
      <i />
      {stateLabels[state]}
    </span>
  )
}

export function CategoryTag({ category, onClick }: { category: string | null; onClick?: () => void }) {
  if (!category) return <span className="muted-cell">—</span>
  const content = (
    <>
      <i style={{ background: colorOfCategory(category) }} />
      {capitalize(category)}
    </>
  )
  return onClick ? (
    <button
      type="button"
      className="category-tag link"
      title={`Show ${category} vouchers`}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {content}
    </button>
  ) : (
    <span className="category-tag">{content}</span>
  )
}

export function VoucherActions({ voucher, nav }: { voucher: AdminVoucher; nav: Nav }) {
  const state = voucherState(voucher)
  return (
    <div className="row-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" title="Edit" aria-label={`Edit ${voucher.title}`} onClick={() => nav.dialog({ type: 'voucher', voucher })}>
        <Edit3 size={16} />
      </button>
      {state === 'available' && (
        <button type="button" title="Expire now" aria-label={`Expire ${voucher.title}`} onClick={() => nav.dialog({ type: 'expire-voucher', voucher })}>
          <TimerOff size={16} />
        </button>
      )}
      {state === 'expired' && (
        <button
          type="button"
          title="Make available again"
          aria-label={`Reactivate ${voucher.title}`}
          onClick={() => nav.dialog({ type: 'reactivate-voucher', voucher })}
        >
          <TimerReset size={16} />
        </button>
      )}
      {state === 'archived' ? (
        <button type="button" title="Restore" aria-label={`Restore ${voucher.title}`} onClick={() => nav.dialog({ type: 'restore-voucher', voucher })}>
          <ArchiveRestore size={16} />
        </button>
      ) : (
        <button
          type="button"
          className="delete"
          title="Archive (delete)"
          aria-label={`Archive ${voucher.title}`}
          onClick={() => nav.dialog({ type: 'archive-voucher', voucher })}
        >
          <Archive size={16} />
        </button>
      )}
    </div>
  )
}

export default function VouchersView({
  data,
  merchants,
  source,
  nav,
  filter,
  reload,
}: {
  data: Loaded<AdminVoucher[]>
  merchants: Merchant[]
  source: Source
  nav: Nav
  filter: Filter
  reload: () => void
}) {
  const [search, setSearch] = useState(filter.query ?? '')
  const [state, setState] = useState<'all' | VoucherState>((filter.status as VoucherState) ?? 'all')
  const [category, setCategory] = useState(filter.category ?? 'all')
  const [merchant, setMerchant] = useState(filter.merchantId ? String(filter.merchantId) : 'all')
  const { sort, toggle } = useSort<Column>('title')
  const vouchers = data.status === 'loading' ? [] : (data.value ?? [])
  const categories = [...new Set(vouchers.map((v) => v.category).filter((c): c is string => Boolean(c)))].sort()
  const merchantOptions = [...merchants]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((m) => [m.id, `${m.code} · ${m.name}${m.is_active ? '' : ' (deactivated)'}`] as const)
  const activeMerchants = merchants.filter((m) => m.is_active).length
  const merchantMatches = (voucher: AdminVoucher) =>
    merchant === 'all' || (merchant === 'none' ? voucher.merchant_id === null : voucher.merchant_id === Number(merchant))

  const query = search.trim().toLowerCase()
  const matching = vouchers.filter(
    (voucher) =>
      `${voucher.title} ${voucher.description} ${voucher.merchant_code ?? ''} ${voucher.merchant_name ?? ''}`.toLowerCase().includes(query) &&
      (category === 'all' || voucher.category === category) &&
      merchantMatches(voucher),
  )
  const filtered = sortRows(
    matching.filter((voucher) => state === 'all' || voucherState(voucher) === state),
    sort,
    value,
  )
  const { rows, pager, reset } = usePaged(filtered)
  const count = (wanted: VoucherState) => matching.filter((voucher) => voucherState(voucher) === wanted).length

  return (
    <section className="content-card">
      <PanelHeading
        eyebrow="Rewards"
        title="Voucher Catalog"
        description="What users can redeem with their credits in the mobile app. Link a voucher to a merchant with its merchant code (type a new code to add the merchant). Deleting archives a voucher; users keep what they redeemed."
        source={source}
        actions={
          <>
            <SearchField
              value={search}
              placeholder="Search vouchers…"
              onChange={(next) => {
                setSearch(next)
                reset()
              }}
            />
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'vouchers.csv',
                  ['ID', 'Title', 'Merchant code', 'Merchant', 'Category', 'Price', 'State', 'Availability', 'Expires', 'Redemptions', 'Credits spent'],
                  filtered.map((v) => [
                    v.id,
                    v.title,
                    v.merchant_code,
                    v.merchant_name,
                    v.category,
                    v.credits,
                    voucherState(v),
                    v.availability_label,
                    v.expires_at,
                    v.redemption_count,
                    v.credits_spent,
                  ]),
                )
              }
            />
            <Button variant="quiet" title="Add, edit or deactivate partner shops" onClick={() => nav.openMerchants()}>
              <Store size={16} /> Merchants <em className="button-count">{formatNumber(activeMerchants)}</em>
            </Button>
            <Button onClick={() => nav.dialog({ type: 'voucher' })}>
              <Plus size={17} /> Add voucher
            </Button>
          </>
        }
      />
      <div className="toolbar">
        <Segmented
          value={state}
          onChange={(next) => {
            setState(next)
            reset()
          }}
          options={[
            { value: 'all', label: 'All', count: matching.length },
            { value: 'available', label: 'Available', count: count('available') },
            { value: 'expired', label: 'Expired', count: count('expired') },
            { value: 'archived', label: 'Archived', count: count('archived') },
          ]}
        />
        <SelectField
          label="Filter by category"
          value={category}
          onChange={(next) => {
            setCategory(next)
            reset()
          }}
        >
          <option value="all">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {capitalize(item)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Filter by merchant"
          value={merchant}
          onChange={(next) => {
            setMerchant(next)
            reset()
          }}
        >
          <option value="all">All merchants</option>
          <option value="none">No merchant (Carbon Tracker)</option>
          {merchantOptions.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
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
                  <SortHeader label="Voucher" column="title" sort={sort} onSort={toggle} />
                  <SortHeader label="Merchant" column="merchant" sort={sort} onSort={toggle} />
                  <SortHeader label="Category" column="category" sort={sort} onSort={toggle} />
                  <SortHeader label="Price" column="credits" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Redeemed" column="redeemed" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Credits spent" column="spent" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Availability" column="availability" sort={sort} onSort={toggle} />
                  <SortHeader label="State" column="state" sort={sort} onSort={toggle} />
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((voucher) => (
                  <tr key={voucher.id} className={`clickable-row ${voucher.is_archived ? 'dimmed' : ''}`} onClick={() => nav.openVoucher(voucher.id)}>
                    <td>
                      <div className="voucher-name">
                        <span className="voucher-icon" style={{ color: colorOfCategory(voucher.category) }}>
                          <Gift size={16} />
                        </span>
                        <span>
                          <strong>{voucher.title}</strong>
                          <small>{voucher.description || 'No description'}</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <MerchantTag
                        code={voucher.merchant_code}
                        name={voucher.merchant_name}
                        onClick={() => {
                          setMerchant(String(voucher.merchant_id))
                          reset()
                        }}
                      />
                    </td>
                    <td>
                      <CategoryTag
                        category={voucher.category}
                        onClick={() => {
                          setCategory(voucher.category ?? 'all')
                          reset()
                        }}
                      />
                    </td>
                    <td className="align-right">
                      <strong>{formatNumber(voucher.credits)}</strong>
                    </td>
                    <td className="align-right">
                      {voucher.redemption_count > 0 ? (
                        <button
                          type="button"
                          className="text-link"
                          title="Show who redeemed it"
                          onClick={(event) => {
                            event.stopPropagation()
                            nav.go('redemptions', { voucherId: voucher.id })
                          }}
                        >
                          {formatNumber(voucher.redemption_count)}
                        </button>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className="align-right">{formatNumber(voucher.credits_spent)}</td>
                    <td className="muted-cell">{voucher.availability_label}</td>
                    <td>
                      <VoucherStatePill voucher={voucher} />
                    </td>
                    <td>
                      <VoucherActions voucher={voucher} nav={nav} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <EmptyState
              icon={<Gift size={27} />}
              title={vouchers.length === 0 ? 'No vouchers yet' : 'No vouchers found'}
              text={vouchers.length === 0 ? 'Add the first reward users can redeem with their credits.' : 'Try another search or filter.'}
              action={
                vouchers.length === 0 ? (
                  <Button onClick={() => nav.dialog({ type: 'voucher' })}>
                    <Plus size={16} /> Add voucher
                  </Button>
                ) : (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setSearch('')
                      setState('all')
                      setCategory('all')
                      setMerchant('all')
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
