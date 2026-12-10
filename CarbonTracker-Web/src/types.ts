import type { AdminOverview, AdminTrip, AdminUser, AdminVoucher, EmissionFactor, Merchant, Redemption } from './api'

export type Tab = 'users' | 'vouchers' | 'redemptions' | 'trips' | 'factors' | 'analytics'

export const TABS: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Users' },
  { id: 'vouchers', label: 'Vouchers' },
  { id: 'redemptions', label: 'Redemptions' },
  { id: 'trips', label: 'Trips' },
  { id: 'factors', label: 'Emission Factors' },
  { id: 'analytics', label: 'Analytics' },
]

/** Pre-set filters when one view links to another (e.g. a donut slice opens Redemptions for that category). */
export type Filter = {
  mode?: string
  category?: string
  voucherId?: number
  merchantId?: number
  status?: string
  query?: string
  /** Redemptions: open with this code already looked up. */
  code?: string
}

export type Collections = {
  overview: AdminOverview
  users: AdminUser[]
  trips: AdminTrip[]
  factors: EmissionFactor[]
  vouchers: AdminVoucher[]
  redemptions: Redemption[]
  merchants: Merchant[]
}
export type CollectionKey = keyof Collections
export const COLLECTIONS: CollectionKey[] = ['overview', 'users', 'trips', 'factors', 'vouchers', 'redemptions', 'merchants']

export type Loaded<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: string; value?: T }

export type DialogState =
  | { type: 'user'; user?: AdminUser }
  | { type: 'credits'; user: AdminUser }
  | { type: 'password'; user: { id: number; full_name: string; email: string } }
  | { type: 'delete-user'; user: AdminUser }
  | { type: 'toggle-user'; user: AdminUser }
  | { type: 'voucher'; voucher?: AdminVoucher }
  | { type: 'expire-voucher'; voucher: AdminVoucher }
  | { type: 'reactivate-voucher'; voucher: AdminVoucher }
  | { type: 'archive-voucher'; voucher: AdminVoucher }
  | { type: 'restore-voucher'; voucher: AdminVoucher }
  | { type: 'factor'; factor?: { mode: string; factor: number; unit: string; source: 'custom' | 'default' } }
  | { type: 'delete-factor'; factor: EmissionFactor }
  | { type: 'merchant'; merchant?: Merchant }
  | { type: 'toggle-merchant'; merchant: Merchant }
  | { type: 'delete-merchant'; merchant: Merchant }

export type DrawerState =
  | { type: 'user'; id: number }
  | { type: 'voucher'; id: number }
  | { type: 'trip'; id: number }
  /** Merchant management, opened from the Vouchers tab. */
  | { type: 'merchants'; query?: string }

/** What every view can do: open detail panels, open dialogs, and jump to another tab with a filter. */
export type Nav = {
  openUser: (id: number) => void
  openVoucher: (id: number) => void
  openTrip: (id: number) => void
  /** Opens merchant management (optionally searching for a code). */
  openMerchants: (query?: string) => void
  go: (tab: Tab, filter?: Filter) => void
  dialog: (dialog: DialogState) => void
  selfId: number
}

/** Voucher state as the console shows it. */
export type VoucherState = 'available' | 'expired' | 'archived'
export const voucherState = (voucher: AdminVoucher): VoucherState =>
  voucher.is_archived ? 'archived' : voucher.status === 'expired' ? 'expired' : 'available'

// Built-in factor modes of carbon_backend (app/services/carbon_metrics.py DEFAULT_EMISSION_FACTORS).
export const DEFAULT_MODES = new Set([
  'Walking',
  'Bicycle',
  'E-Bus',
  'Bus',
  'Petrol Bus',
  'Car',
  'Petrol Car',
  'E-Motorbike',
  'Motorbike',
  'Petrol Motorbike',
  'E-Car',
])
