import { useState } from 'react'
import { Receipt } from 'lucide-react'
import type { AdminVoucher, Backend, Redemption } from '../api'
import { capitalize, downloadCsv, formatDateTime, formatNumber, sortRows } from '../format'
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
  Segmented,
  type Source,
  TextLink,
  UserLink,
} from '../ui'
import CodeCheck from './CodeCheck'
import { CategoryTag, MerchantTag } from './VouchersView'

type Column = 'date' | 'code' | 'user' | 'voucher' | 'merchant' | 'category' | 'credits' | 'used'
type UsedFilter = 'all' | 'unused' | 'used'

const value = (row: Redemption, column: Column): string | number => {
  switch (column) {
    case 'date':
      return row.redeemed_at
    case 'code':
      return row.code
    case 'merchant':
      return row.merchant_code ?? ''
    case 'used':
      return row.used_at ?? ''
    case 'user':
      return row.user_name
    case 'voucher':
      return row.voucher_title
    case 'category':
      return row.category ?? ''
    case 'credits':
      return row.credits
  }
}

export default function RedemptionsView({
  data,
  vouchers,
  backend,
  source,
  nav,
  filter,
  reload,
  onCodeChanged,
}: {
  data: Loaded<Redemption[]>
  vouchers: AdminVoucher[]
  backend: Backend
  source: Source
  nav: Nav
  filter: Filter
  reload: () => void
  onCodeChanged: (message: string) => void
}) {
  const [search, setSearch] = useState(filter.query ?? '')
  const [voucherId, setVoucherId] = useState(filter.voucherId ? String(filter.voucherId) : 'all')
  const [category, setCategory] = useState(filter.category ?? 'all')
  const [merchant, setMerchant] = useState(filter.merchantId ? String(filter.merchantId) : 'all')
  const [used, setUsed] = useState<UsedFilter>('all')
  // Clicking a code in the table loads it into the checker (a new key remounts it with that code).
  const [checking, setChecking] = useState<{ code?: string; key: number }>({ code: filter.code, key: 0 })
  const { sort, toggle } = useSort<Column>('date', 'desc')
  const redemptions = data.status === 'loading' ? [] : (data.value ?? [])
  const categories = [...new Set(redemptions.map((r) => r.category).filter((c): c is string => Boolean(c)))].sort()
  const voucherOptions = [...new Map(redemptions.map((r) => [r.voucher_id, r.voucher_title])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  )
  const merchantOptions = [
    ...new Map(redemptions.filter((r) => r.merchant_id !== null).map((r) => [r.merchant_id!, `${r.merchant_code} · ${r.merchant_name}`])),
  ].sort((a, b) => a[1].localeCompare(b[1]))

  const query = search.trim().toLowerCase()
  const matching = redemptions.filter(
    (row) =>
      `${row.code} ${row.user_name} ${row.user_email} ${row.voucher_title} ${row.merchant_name ?? ''}`.toLowerCase().includes(query) &&
      (voucherId === 'all' || row.voucher_id === Number(voucherId)) &&
      (category === 'all' || row.category === category) &&
      (merchant === 'all' || (merchant === 'none' ? row.merchant_id === null : row.merchant_id === Number(merchant))),
  )
  const filtered = sortRows(
    matching.filter((row) => used === 'all' || (used === 'used') === (row.used_at !== null)),
    sort,
    value,
  )
  const { rows, pager, reset } = usePaged(filtered)
  const totalCredits = filtered.reduce((sum, row) => sum + row.credits, 0)
  const usedCount = matching.filter((row) => row.used_at !== null).length
  const archived = new Set(vouchers.filter((v) => v.is_archived).map((v) => v.id))
  const check = (code: string) => {
    setChecking((current) => ({ code, key: current.key + 1 }))
    document.querySelector('.code-check')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <section className="content-card">
      <PanelHeading
        eyebrow="Rewards"
        title="Redemptions & Voucher Codes"
        description="Every redemption gives the user a unique code to show at the merchant. Check a code here and mark it used; a code works once. Credits are the price paid at that time."
        source={source}
        actions={
          <>
            <SearchField
              value={search}
              placeholder="Search code, user or voucher…"
              onChange={(next) => {
                setSearch(next)
                reset()
              }}
            />
            <ExportButton
              onClick={() =>
                downloadCsv(
                  'redemptions.csv',
                  ['ID', 'Redeemed at', 'Code', 'Used at', 'Used by', 'User', 'Email', 'Voucher', 'Merchant code', 'Merchant', 'Category', 'Credits'],
                  filtered.map((r) => [
                    r.id,
                    r.redeemed_at,
                    r.code,
                    r.used_at,
                    r.used_by_email,
                    r.user_name,
                    r.user_email,
                    r.voucher_title,
                    r.merchant_code,
                    r.merchant_name,
                    r.category,
                    r.credits,
                  ]),
                )
              }
            />
          </>
        }
      />
      <CodeCheck key={checking.key} backend={backend} nav={nav} initialCode={checking.code} onChanged={onCodeChanged} />
      <div className="toolbar">
        <Segmented
          value={used}
          onChange={(next) => {
            setUsed(next)
            reset()
          }}
          options={[
            { value: 'all', label: 'All', count: matching.length },
            { value: 'unused', label: 'Not used', count: matching.length - usedCount },
            { value: 'used', label: 'Used', count: usedCount },
          ]}
        />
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
          {merchant !== 'all' && merchant !== 'none' && !merchantOptions.some(([id]) => String(id) === merchant) && (
            <option value={merchant}>Selected merchant (no codes yet)</option>
          )}
        </SelectField>
        <SelectField
          label="Filter by voucher"
          value={voucherId}
          onChange={(next) => {
            setVoucherId(next)
            reset()
          }}
        >
          <option value="all">All vouchers</option>
          {voucherOptions.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </SelectField>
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
        <span className="toolbar-summary">
          <b>{formatNumber(filtered.length)}</b> codes · <b>{formatNumber(totalCredits)}</b> credits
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
                  <SortHeader label="Redeemed at" column="date" sort={sort} onSort={toggle} />
                  <SortHeader label="Code" column="code" sort={sort} onSort={toggle} />
                  <SortHeader label="User" column="user" sort={sort} onSort={toggle} />
                  <SortHeader label="Voucher" column="voucher" sort={sort} onSort={toggle} />
                  <SortHeader label="Merchant" column="merchant" sort={sort} onSort={toggle} />
                  <SortHeader label="Category" column="category" sort={sort} onSort={toggle} />
                  <SortHeader label="Credits paid" column="credits" sort={sort} onSort={toggle} align="right" />
                  <SortHeader label="Code status" column="used" sort={sort} onSort={toggle} />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="clickable-row" onClick={() => nav.openVoucher(row.voucher_id)}>
                    <td className="muted-cell">{formatDateTime(row.redeemed_at)}</td>
                    <td>
                      <button
                        type="button"
                        className="merchant-code link"
                        title="Check this code"
                        onClick={(event) => {
                          event.stopPropagation()
                          check(row.code)
                        }}
                      >
                        {row.code}
                      </button>
                    </td>
                    <td>
                      <UserLink id={row.user_id} name={row.user_name} email={row.user_email} onOpen={nav.openUser} />
                    </td>
                    <td>
                      <TextLink title="Open voucher" onClick={() => nav.openVoucher(row.voucher_id)}>
                        {row.voucher_title}
                      </TextLink>
                      {archived.has(row.voucher_id) && <span className="role-tag muted">Archived</span>}
                    </td>
                    <td>
                      <MerchantTag
                        code={row.merchant_code}
                        name={row.merchant_name}
                        onClick={() => {
                          setMerchant(String(row.merchant_id))
                          reset()
                        }}
                      />
                    </td>
                    <td>
                      <CategoryTag
                        category={row.category}
                        onClick={() => {
                          setCategory(row.category ?? 'all')
                          reset()
                        }}
                      />
                    </td>
                    <td className="align-right">
                      <strong className="negative">−{formatNumber(row.credits)}</strong>
                    </td>
                    <td>
                      {row.used_at ? (
                        <span
                          className="state-pill archived"
                          title={`Used ${formatDateTime(row.used_at)}${row.used_by_email ? ` by ${row.used_by_email}` : ''}`}
                        >
                          <i />
                          Used {formatDateTime(row.used_at)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="state-pill available link"
                          title="Check and mark as used"
                          onClick={(event) => {
                            event.stopPropagation()
                            check(row.code)
                          }}
                        >
                          <i />
                          Not used
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <EmptyState
              icon={<Receipt size={27} />}
              title={redemptions.length === 0 ? 'No redemptions yet' : 'No redemptions found'}
              text={redemptions.length === 0 ? 'Redemptions appear when users spend credits on vouchers in the app.' : 'Try another search or filter.'}
              action={
                redemptions.length > 0 && (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setSearch('')
                      setVoucherId('all')
                      setCategory('all')
                      setMerchant('all')
                      setUsed('all')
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
