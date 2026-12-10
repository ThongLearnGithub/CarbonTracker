import { useState } from 'react'
import { Edit3, Plus, Power, Store, Trash2 } from 'lucide-react'
import type { Merchant } from '../api'
import { downloadCsv, formatNumber } from '../format'
import type { Nav } from '../types'
import { Button, Drawer, EmptyState, ExportButton, SearchField, Segmented } from '../ui'

type State = 'all' | 'active' | 'inactive'

/**
 * Merchant management, opened from the Vouchers tab ("Merchants" button). New merchants can also be
 * created straight from the voucher form by typing a code that does not exist yet.
 */
export default function MerchantsPanel({
  merchants,
  nav,
  initialQuery,
  close,
}: {
  merchants: Merchant[]
  nav: Nav
  initialQuery?: string
  close: () => void
}) {
  const [search, setSearch] = useState(initialQuery ?? '')
  const [state, setState] = useState<State>('all')

  const query = search.trim().toLowerCase()
  const matching = merchants.filter((m) => `${m.code} ${m.name} ${m.contact} ${m.address}`.toLowerCase().includes(query))
  const rows = matching.filter((m) => state === 'all' || (state === 'active') === m.is_active)
  const active = matching.filter((m) => m.is_active).length

  return (
    <Drawer
      eyebrow="Vouchers · partners"
      title="Merchants"
      subtitle="Partner shops that honour vouchers. A voucher's codes start with its merchant code."
      close={close}
    >
      <div className="drawer-actions">
        <Button onClick={() => nav.dialog({ type: 'merchant' })}>
          <Plus size={15} /> Add merchant
        </Button>
        <Button variant="quiet" onClick={() => nav.dialog({ type: 'voucher' })}>
          <Plus size={15} /> Add voucher
        </Button>
        <ExportButton
          onClick={() =>
            downloadCsv(
              'merchants.csv',
              ['ID', 'Code', 'Name', 'Contact', 'Address', 'Active', 'Vouchers', 'Codes issued', 'Codes used'],
              rows.map((m) => [m.id, m.code, m.name, m.contact, m.address, m.is_active ? 'yes' : 'no', m.voucher_count, m.redemption_count, m.used_count]),
            )
          }
        />
      </div>

      <div className="merchant-panel-filters">
        <SearchField value={search} placeholder="Search code, name, contact…" onChange={setSearch} />
        <Segmented
          value={state}
          onChange={setState}
          options={[
            { value: 'all', label: 'All', count: matching.length },
            { value: 'active', label: 'Active', count: active },
            { value: 'inactive', label: 'Deactivated', count: matching.length - active },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Store size={24} />}
          title={merchants.length === 0 ? 'No merchants yet' : 'No merchants found'}
          text={
            merchants.length === 0
              ? 'Add one here, or type a new merchant code when you create a voucher.'
              : 'Try another search or filter.'
          }
        />
      ) : (
        <ul className="merchant-list">
          {rows.map((merchant) => (
            <li key={merchant.id} className={merchant.is_active ? '' : 'dimmed'}>
              <div className="merchant-list-head">
                <span className="merchant-code">{merchant.code}</span>
                <span className="merchant-list-name">
                  <strong>{merchant.name}</strong>
                  <small>{[merchant.address, merchant.contact].filter(Boolean).join(' · ') || 'No address or contact'}</small>
                </span>
                <span className={`state-pill ${merchant.is_active ? 'available' : 'archived'}`}>
                  <i />
                  {merchant.is_active ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <div className="merchant-list-foot">
                <button type="button" className="text-link" title="Show its vouchers" onClick={() => nav.go('vouchers', { merchantId: merchant.id })}>
                  {formatNumber(merchant.voucher_count)} vouchers
                </button>
                <button
                  type="button"
                  className="text-link"
                  title="Show the codes issued"
                  onClick={() => nav.go('redemptions', { merchantId: merchant.id })}
                >
                  {formatNumber(merchant.redemption_count)} codes issued
                </button>
                <span className="muted-cell">{formatNumber(merchant.used_count)} used</span>
                <div className="row-actions">
                  <button type="button" title="Edit" aria-label={`Edit ${merchant.name}`} onClick={() => nav.dialog({ type: 'merchant', merchant })}>
                    <Edit3 size={16} />
                  </button>
                  <button
                    type="button"
                    title={merchant.is_active ? 'Deactivate' : 'Activate'}
                    aria-label={`${merchant.is_active ? 'Deactivate' : 'Activate'} ${merchant.name}`}
                    onClick={() => nav.dialog({ type: 'toggle-merchant', merchant })}
                  >
                    <Power size={16} />
                  </button>
                  <button
                    type="button"
                    className="delete"
                    title="Delete"
                    aria-label={`Delete ${merchant.name}`}
                    onClick={() => nav.dialog({ type: 'delete-merchant', merchant })}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  )
}
