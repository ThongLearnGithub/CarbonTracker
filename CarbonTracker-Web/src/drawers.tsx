import { useEffect, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Car,
  Coins,
  Edit3,
  Gift,
  KeyRound,
  Power,
  Receipt,
  ShieldCheck,
  TimerOff,
  TimerReset,
  Trash2,
  Wrench,
} from 'lucide-react'
import { messageOf, type AdminTrip, type AdminUser, type AdminVoucher, type AdminWallet, type Backend, type Redemption } from './api'
import { formatDate, formatDateTime, formatNumber, roleLabels, signed } from './format'
import { voucherState, type Nav } from './types'
import { Avatar, Button, Drawer, EmptyState, LoadingRows, Segmented, Stat, TextLink, UserLink } from './ui'
import { ModeIcon } from './views/FactorsView'
import { CategoryTag, MerchantTag, VoucherStatePill } from './views/VouchersView'

const LIST_LIMIT = 50

function NotFound({ what, close }: { what: string; close: () => void }) {
  return (
    <Drawer eyebrow="Details" title={`${what} not found`} close={close}>
      <EmptyState icon={<Receipt size={27} />} title={`This ${what.toLowerCase()} no longer exists`} text="It may have been deleted." />
    </Drawer>
  )
}

const kindIcon = { trip_earned: Car, voucher_redeemed: Gift, admin_adjustment: Wrench }
const kindLabel = { trip_earned: 'Trip', voucher_redeemed: 'Voucher', admin_adjustment: 'Admin adjustment' }

export function UserDrawer({
  user,
  backend,
  version,
  trips,
  redemptions,
  nav,
  close,
}: {
  user: AdminUser | undefined
  backend: Backend
  /** Changes after every mutation, so the credit history is fetched again. */
  version: number
  trips: AdminTrip[]
  redemptions: Redemption[]
  nav: Nav
  close: () => void
}) {
  const [section, setSection] = useState<'wallet' | 'trips' | 'redemptions'>('wallet')
  const [wallet, setWallet] = useState<{ id: number; value?: AdminWallet; error?: string } | null>(null)
  const userId = user?.id

  useEffect(() => {
    if (userId === undefined) return
    let active = true
    backend.wallet(userId).then(
      (value) => active && setWallet({ id: userId, value }),
      (error: unknown) => active && setWallet({ id: userId, error: messageOf(error) }),
    )
    return () => {
      active = false
    }
  }, [backend, userId, version])

  if (!user) return <NotFound what="User" close={close} />
  const own = wallet?.id === user.id ? wallet : null
  const userTrips = trips.filter((trip) => trip.user_id === user.id)
  const userRedemptions = redemptions.filter((row) => row.user_id === user.id)
  const isSelf = user.id === nav.selfId

  return (
    <Drawer
      eyebrow="Account"
      title={
        <span className="drawer-title">
          <Avatar id={user.id} name={user.full_name} size="large" />
          <span>
            {user.full_name}
            <small>{user.email}</small>
          </span>
        </span>
      }
      close={close}
    >
      <div className="tag-row">
        <span className={`role-tag ${user.role}`}>{roleLabels[user.role]}</span>
        {isSelf && <span className="role-tag you">You</span>}
        <span className={`status ${user.is_active ? 'active' : 'inactive'}`}>
          <i />
          {user.is_active ? 'Active' : 'Disabled'}
        </span>
        <span className="muted-cell">Joined {formatDate(user.created_at)}</span>
      </div>

      <div className="drawer-actions">
        <Button onClick={() => nav.dialog({ type: 'credits', user })}>
          <Coins size={15} /> Adjust credits
        </Button>
        <Button variant="quiet" onClick={() => nav.dialog({ type: 'password', user })}>
          <KeyRound size={15} /> {isSelf ? 'Change password' : 'Set password'}
        </Button>
        <Button variant="quiet" onClick={() => nav.dialog({ type: 'user', user })}>
          <Edit3 size={15} /> Edit
        </Button>
        <Button
          variant="quiet"
          disabled={isSelf}
          title={isSelf ? 'You cannot disable your own account' : undefined}
          onClick={() => nav.dialog({ type: 'toggle-user', user })}
        >
          <Power size={15} /> {user.is_active ? 'Disable' : 'Enable'}
        </Button>
        <Button
          variant="danger"
          disabled={isSelf}
          title={isSelf ? 'You cannot delete your own account' : undefined}
          onClick={() => nav.dialog({ type: 'delete-user', user })}
        >
          <Trash2 size={15} /> Delete
        </Button>
      </div>

      <div className="stat-grid">
        <Stat label="Balance" value={formatNumber(user.credits_balance)} />
        <Stat label="Earned from trips" value={own?.value ? `+${formatNumber(own.value.credits_earned)}` : '…'} tone="green" />
        <Stat label="Spent on vouchers" value={own?.value ? `−${formatNumber(own.value.credits_spent)}` : '…'} tone="red" />
        <Stat label="Admin adjustments" value={own?.value ? signed(own.value.credits_adjusted) : '…'} />
        <Stat label="Trips" value={formatNumber(user.trip_count)} onClick={() => setSection('trips')} />
        <Stat label="CO₂ saved" value={`${formatNumber(user.co2_saved_kg, 1)} kg`} tone="green" />
      </div>

      <Segmented
        value={section}
        onChange={setSection}
        options={[
          { value: 'wallet', label: 'Credit history', count: own?.value?.entries.length },
          { value: 'trips', label: 'Trips', count: userTrips.length },
          { value: 'redemptions', label: 'Vouchers', count: userRedemptions.length },
        ]}
      />

      {section === 'wallet' &&
        (!own ? (
          <LoadingRows />
        ) : own.error ? (
          <p className="dialog-notice">{own.error}</p>
        ) : own.value!.entries.length === 0 ? (
          <EmptyState icon={<Coins size={24} />} title="No credit history" text="Credits appear after the first trip or adjustment." />
        ) : (
          <ul className="ledger">
            {own.value!.entries.slice(0, LIST_LIMIT * 2).map((entry) => {
              const Icon = kindIcon[entry.kind] ?? Coins
              const open =
                entry.voucher_id !== null
                  ? () => nav.openVoucher(entry.voucher_id!)
                  : entry.trip_id !== null
                    ? () => nav.openTrip(entry.trip_id!)
                    : undefined
              const body = (
                <>
                  <span className={`ledger-icon ${entry.kind}`}>
                    <Icon size={15} />
                  </span>
                  <span className="ledger-copy">
                    <b>{entry.title}</b>
                    <small>
                      {kindLabel[entry.kind] ?? entry.kind} · {formatDateTime(entry.date)}
                      {entry.admin_email && ` · by ${entry.admin_email}`}
                    </small>
                  </span>
                  <span className="ledger-amount">
                    <b className={entry.amount >= 0 ? 'green' : 'red'}>{signed(entry.amount)}</b>
                    <small>bal. {formatNumber(entry.balance_after)}</small>
                  </span>
                </>
              )
              return (
                <li key={entry.id}>
                  {open ? (
                    <button type="button" className="ledger-row" onClick={open} title={entry.voucher_id ? 'Open voucher' : 'Open trip'}>
                      {body}
                    </button>
                  ) : (
                    <div className="ledger-row">{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
        ))}

      {section === 'trips' &&
        (userTrips.length === 0 ? (
          <EmptyState icon={<Car size={24} />} title="No trips" text="This user has not logged a trip yet." />
        ) : (
          <>
            <ul className="ledger">
              {userTrips.slice(0, LIST_LIMIT).map((trip) => (
                <li key={trip.id}>
                  <button type="button" className="ledger-row" onClick={() => nav.openTrip(trip.id)}>
                    <span className="ledger-icon trip_earned">
                      <ModeIcon mode={trip.transport_modes[0] ?? ''} size={15} />
                    </span>
                    <span className="ledger-copy">
                      <b>
                        {formatNumber(trip.distance_km, 2)} km · {trip.transport_modes.join(' + ')}
                      </b>
                      <small>
                        {formatDate(trip.date)} · {formatNumber(trip.co2_saved_kg, 2)} kg CO₂ saved
                      </small>
                    </span>
                    <span className="ledger-amount">
                      <b className="green">+{formatNumber(trip.credits)}</b>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="ghost" onClick={() => nav.go('trips', { query: user.email })}>
              Open all in Trips <ArrowRight size={14} />
            </Button>
          </>
        ))}

      {section === 'redemptions' &&
        (userRedemptions.length === 0 ? (
          <EmptyState icon={<Gift size={24} />} title="No vouchers redeemed" text="This user has not redeemed a voucher yet." />
        ) : (
          <>
            <ul className="ledger">
              {userRedemptions.slice(0, LIST_LIMIT).map((row) => (
                <li key={row.id}>
                  <button type="button" className="ledger-row" onClick={() => nav.openVoucher(row.voucher_id)}>
                    <span className="ledger-icon voucher_redeemed">
                      <Gift size={15} />
                    </span>
                    <span className="ledger-copy">
                      <b>{row.voucher_title}</b>
                      <small>
                        <span className="merchant-code">{row.code}</span> · {row.used_at ? 'used' : 'not used'} ·{' '}
                        {formatDateTime(row.redeemed_at)}
                      </small>
                    </span>
                    <span className="ledger-amount">
                      <b className="red">−{formatNumber(row.credits)}</b>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="ghost" onClick={() => nav.go('redemptions', { query: user.email })}>
              Open all in Redemptions <ArrowRight size={14} />
            </Button>
          </>
        ))}
    </Drawer>
  )
}

export function VoucherDrawer({
  voucher,
  redemptions,
  nav,
  close,
}: {
  voucher: AdminVoucher | undefined
  redemptions: Redemption[]
  nav: Nav
  close: () => void
}) {
  if (!voucher) return <NotFound what="Voucher" close={close} />
  const state = voucherState(voucher)
  const rows = redemptions.filter((row) => row.voucher_id === voucher.id)

  return (
    <Drawer eyebrow={`Voucher #${voucher.id}`} title={voucher.title} subtitle={voucher.description || 'No description'} close={close}>
      <div className="tag-row">
        <VoucherStatePill voucher={voucher} />
        <CategoryTag category={voucher.category} onClick={voucher.category ? () => nav.go('vouchers', { category: voucher.category! }) : undefined} />
        <span className="muted-cell">★ {formatNumber(voucher.rating, 1)}</span>
      </div>

      <div className="drawer-merchant">
        <span>Merchant</span>
        {voucher.merchant_code ? (
          <MerchantTag code={voucher.merchant_code} name={voucher.merchant_name} onClick={() => nav.openMerchants(voucher.merchant_code!)} />
        ) : (
          <small>None — Carbon Tracker reward. Codes start with CT-.</small>
        )}
      </div>

      <div className="drawer-actions">
        <Button onClick={() => nav.dialog({ type: 'voucher', voucher })}>
          <Edit3 size={15} /> Edit
        </Button>
        {state === 'available' && (
          <Button variant="quiet" onClick={() => nav.dialog({ type: 'expire-voucher', voucher })}>
            <TimerOff size={15} /> Expire now
          </Button>
        )}
        {state === 'expired' && (
          <Button variant="quiet" onClick={() => nav.dialog({ type: 'reactivate-voucher', voucher })}>
            <TimerReset size={15} /> Make available
          </Button>
        )}
        {state === 'archived' ? (
          <Button variant="quiet" onClick={() => nav.dialog({ type: 'restore-voucher', voucher })}>
            <ArchiveRestore size={15} /> Restore
          </Button>
        ) : (
          <Button variant="danger" onClick={() => nav.dialog({ type: 'archive-voucher', voucher })}>
            <Archive size={15} /> Archive
          </Button>
        )}
      </div>

      <div className="stat-grid">
        <Stat label="Price" value={`${formatNumber(voucher.credits)} credits`} />
        <Stat label="Redeemed" value={formatNumber(voucher.redemption_count)} />
        <Stat label="Credits spent" value={formatNumber(voucher.credits_spent)} />
        <Stat label="Shown in app as" value={voucher.availability_label} />
        <Stat label="Expires" value={voucher.expires_at ? formatDateTime(voucher.expires_at) : 'No expiry date'} />
        <Stat label="Created" value={formatDate(voucher.created_at)} />
      </div>

      {state === 'archived' && (
        <p className="dialog-notice">
          Archived: hidden from the catalog and cannot be redeemed. Users who redeemed it still see it and keep what they paid.
        </p>
      )}

      <h3 className="drawer-section">
        Redeemed by <span>{formatNumber(rows.length)}</span>
      </h3>
      {rows.length === 0 ? (
        <EmptyState icon={<Gift size={24} />} title="Not redeemed yet" text="Redemptions from the mobile app appear here." />
      ) : (
        <>
          <ul className="ledger">
            {rows.slice(0, LIST_LIMIT).map((row) => (
              <li key={row.id}>
                <div className="ledger-row">
                  <UserLink id={row.user_id} name={row.user_name} email={row.user_email} onOpen={nav.openUser} />
                  <span className="ledger-amount">
                    <button
                      type="button"
                      className="merchant-code link"
                      title={row.used_at ? `Used ${formatDateTime(row.used_at)}` : 'Not used yet — check this code'}
                      onClick={() => nav.go('redemptions', { code: row.code })}
                    >
                      {row.code} {row.used_at ? '✓' : ''}
                    </button>
                    <small>{formatDateTime(row.redeemed_at)}</small>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <Button variant="ghost" onClick={() => nav.go('redemptions', { voucherId: voucher.id })}>
            Open in Redemptions <ArrowRight size={14} />
          </Button>
        </>
      )}
    </Drawer>
  )
}

export function TripDrawer({ trip, nav, close }: { trip: AdminTrip | undefined; nav: Nav; close: () => void }) {
  if (!trip) return <NotFound what="Trip" close={close} />
  return (
    <Drawer eyebrow={`Trip #${trip.id}`} title={`${formatNumber(trip.distance_km, 2)} km on ${formatDate(trip.date)}`} close={close}>
      <div className="tag-row">
        {trip.transport_modes.map((mode) => (
          <button type="button" key={mode} className="mode-pill" title={`Show ${mode} trips`} onClick={() => nav.go('trips', { mode })}>
            <ModeIcon mode={mode} size={13} /> {mode}
          </button>
        ))}
      </div>
      <h3 className="drawer-section">Logged by</h3>
      <div className="ledger-row">
        <UserLink id={trip.user_id} name={trip.user_name} email={trip.user_email} onOpen={nav.openUser} />
      </div>
      <div className="stat-grid two">
        <Stat label="Distance" value={`${formatNumber(trip.distance_km, 2)} km`} />
        <Stat label="Credits earned" value={`+${formatNumber(trip.credits)}`} tone="green" />
        <Stat label="CO₂ emitted" value={`${formatNumber(trip.co2_emitted_kg, 2)} kg`} />
        <Stat label="CO₂ saved" value={`${formatNumber(trip.co2_saved_kg, 2)} kg`} tone="green" />
      </div>
      <p className="calc-note">
        <ShieldCheck size={16} />
        CO₂ and credits are computed by the backend from the emission factors when the trip is logged: saved = (0.5 −
        factor) × km, 1 credit per kg saved. Petrol cars and motorbikes earn nothing.
      </p>
      <div className="drawer-actions">
        <Button variant="quiet" onClick={() => nav.go('trips', { query: trip.user_email })}>
          All trips of {trip.user_name}
        </Button>
        <TextLink onClick={() => nav.go('factors')}>Emission factors</TextLink>
      </div>
    </Drawer>
  )
}
