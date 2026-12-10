import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Bell,
  Car,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Gift,
  KeyRound,
  Leaf,
  LogOut,
  Power,
  Receipt,
  RefreshCw,
  ShieldCheck,
  TimerOff,
  TimerReset,
  Trash2,
  TrendingUp,
  Trophy,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { API_BASE_URL, checkHealth, liveBackend, messageOf, type Backend, type SessionUser } from './api'
import { createDemoBackend, demoAdmin } from './demoBackend'
import { CreditDialog, FactorDialog, MerchantDialog, PasswordDialog, UserDialog, VoucherDialog } from './dialogs'
import { TripDrawer, UserDrawer, VoucherDrawer } from './drawers'
import { formatDateTime, formatNumber, initialsOf, signed } from './format'
import { useDismiss } from './hooks'
import {
  COLLECTIONS,
  DEFAULT_MODES,
  TABS,
  type CollectionKey,
  type Collections,
  type DialogState,
  type DrawerState,
  type Filter,
  type Loaded,
  type Nav,
  type Tab,
} from './types'
import { ConfirmDialog, type Source } from './ui'
import AnalyticsView, { type HealthState } from './views/AnalyticsView'
import FactorsView from './views/FactorsView'
import MerchantsPanel from './views/MerchantsPanel'
import RedemptionsView from './views/RedemptionsView'
import TripsView from './views/TripsView'
import UsersView from './views/UsersView'
import VouchersView from './views/VouchersView'
import './AdminDashboard.css'

export type Session = { token: string; user: SessionUser }

type DataState = { [K in CollectionKey]: Loaded<Collections[K]> }

const HEALTH_REFRESH_MS = 30_000
const SEEN_KEY = 'carbon-admin-notifications-seen'
const tabIcons: Record<Tab, LucideIcon> = {
  users: UserRound,
  vouchers: Gift,
  redemptions: Receipt,
  trips: Car,
  factors: Leaf,
  analytics: TrendingUp,
}

const tabFromHash = (): Tab => {
  const hash = window.location.hash.replace(/^#/, '') as Tab
  return TABS.some((tab) => tab.id === hash) ? hash : 'users'
}

const readSeen = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0
  } catch {
    return 0
  }
}
// Timestamps arrive with an offset (created_at) or as local time without one (redeemed_at); compare them as instants.
const instant = (value: string) => new Date(value).getTime() || 0

const EMPTY: never[] = []
const isPast = (value: string | null) => value !== null && new Date(value) <= new Date()
const inDays = (from: Date | null, days: number) => (from ?? new Date(0)).getTime() + days * 86_400_000

const valueOf = <T,>(loaded: Loaded<T>): T | undefined => (loaded.status === 'loading' ? undefined : loaded.value)

function KpiCard({
  icon,
  title,
  value,
  detail,
  color,
  action,
  onClick,
}: {
  icon: LucideIcon
  title: string
  value: string
  detail: string
  color: string
  action: string
  onClick: () => void
}) {
  const Icon = icon
  return (
    <button type="button" className="kpi-card" onClick={onClick} title={action}>
      <span className={`kpi-icon ${color}`}>
        <Icon size={22} />
      </span>
      <span className="kpi-copy">
        <span className="kpi-title">{title}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </span>
      <span className="kpi-more">{action} →</span>
    </button>
  )
}

type Notice = { id: string; time: string; at: number; icon: LucideIcon; title: string; text: string; open: () => void }

export default function AdminDashboard({
  session,
  onSignOut,
  onSessionExpired,
}: {
  /** null = demo mode: everything runs on the in-memory demo backend */
  session: Session | null
  onSignOut: () => void
  onSessionExpired: () => void
}) {
  const token = session?.token ?? null
  // onSessionExpired must be stable (useCallback in App), or the backend and all data would reload on every render.
  const backend: Backend = useMemo(() => (token ? liveBackend(token, onSessionExpired) : createDemoBackend()), [token, onSessionExpired])
  const profile = session?.user ?? demoAdmin
  const selfId = profile.id

  const [data, setData] = useState<DataState>(
    () => Object.fromEntries(COLLECTIONS.map((key) => [key, { status: 'loading' }])) as DataState,
  )
  const [version, setVersion] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [filter, setFilter] = useState<{ value: Filter; key: number }>({ value: {}, key: 0 })
  const [drawer, setDrawer] = useState<DrawerState | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null)
  const [health, setHealth] = useState<HealthState>({ status: 'checking' })
  const [menu, setMenu] = useState<'profile' | 'notifications' | null>(null)
  const [seen, setSeen] = useState(readSeen)
  const toastTimer = useRef<number | undefined>(undefined)

  const notify = useCallback((text: string, error = false) => {
    window.clearTimeout(toastTimer.current)
    setToast({ text, error })
    toastTimer.current = window.setTimeout(() => setToast(null), error ? 5000 : 2800)
  }, [])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // Stale values stay on screen while a reload runs; a failed reload keeps them and reports the error.
  const load = useCallback(
    async (keys: CollectionKey[] = COLLECTIONS) => {
      setSyncing(true)
      const results = await Promise.allSettled(keys.map((key) => (backend[key] as () => Promise<unknown>)()))
      setData((current) => {
        const next = { ...current }
        keys.forEach((key, index) => {
          const result = results[index]
          const previous = valueOf(current[key] as Loaded<unknown>)
          ;(next as Record<CollectionKey, Loaded<unknown>>)[key] =
            result.status === 'fulfilled'
              ? { status: 'ready', value: result.value }
              : { status: 'error', error: messageOf(result.reason), value: previous }
        })
        return next
      })
      setSyncing(false)
      setLastSync(new Date())
      const failed = results.find((result) => result.status === 'rejected')
      if (failed) notify(`Some data could not be loaded: ${messageOf(failed.reason)}`, true)
    },
    [backend, notify],
  )

  useEffect(() => {
    // Fetching from the backend is the external system here; state is only set after the requests resolve.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const ping = useCallback(async () => {
    try {
      const result = await checkHealth()
      setHealth(result.ok ? { status: 'live', latencyMs: result.latencyMs, checkedAt: new Date() } : { status: 'offline', checkedAt: new Date() })
    } catch {
      setHealth({ status: 'offline', checkedAt: new Date() })
    }
  }, [])
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void ping()
    const timer = window.setInterval(() => void ping(), HEALTH_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [ping])

  // Tabs are in the URL hash, so the browser back button and reloads keep the current section.
  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Ctrl+K / ⌘K focuses the search box of the current section.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        const input = document.querySelector<HTMLInputElement>('[data-search]')
        if (input) {
          event.preventDefault()
          input.focus()
          input.select()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Keep the selected tab visible inside the horizontally scrollable tab bar.
  const tabBarRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = tabBarRef.current
    const active = bar?.querySelector<HTMLElement>('button.active')
    if (!bar || !active) return
    const left = active.offsetLeft - bar.offsetLeft
    const right = left + active.offsetWidth
    if (left < bar.scrollLeft + 8) bar.scrollTo({ left: Math.max(0, left - 24), behavior: 'smooth' })
    else if (right > bar.scrollLeft + bar.clientWidth - 8)
      bar.scrollTo({ left: right - bar.clientWidth + 24, behavior: 'smooth' })
  }, [tab])

  const go = useCallback((next: Tab, value: Filter = {}, scrollToTabs = true) => {
    setDrawer(null)
    setMenu(null)
    setTab(next)
    setFilter((current) => ({ value, key: current.key + 1 }))
    if (window.location.hash !== `#${next}`) window.history.pushState(null, '', `#${next}`)
    if (!scrollToTabs) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    // Scroll so the tab bar sits just below the sticky header and the new section's content shows under it.
    window.requestAnimationFrame(() => {
      const tabs = document.querySelector('.tab-shell')
      const header = document.querySelector('.utility-header')
      if (!tabs) return
      const offset = (header?.getBoundingClientRect().height ?? 0) + 16
      window.scrollTo({ top: tabs.getBoundingClientRect().top + window.scrollY - offset, behavior: 'smooth' })
    })
  }, [])

  const nav: Nav = useMemo(
    () => ({
      openUser: (id) => setDrawer({ type: 'user', id }),
      openVoucher: (id) => setDrawer({ type: 'voucher', id }),
      openTrip: (id) => setDrawer({ type: 'trip', id }),
      openMerchants: (query) => setDrawer({ type: 'merchants', query }),
      go,
      dialog: setDialog,
      selfId,
    }),
    [go, selfId],
  )

  const close = () => setDialog(null)

  /** Runs a change, then refreshes the affected data. Throwing keeps the dialog open with the message. */
  const change = async (work: () => Promise<unknown>, keys: CollectionKey[], message: string) => {
    await work()
    close()
    notify(message)
    setVersion((value) => value + 1)
    void load(['overview', ...keys])
  }

  // ----- derived -----

  const users = valueOf(data.users) ?? EMPTY
  const trips = valueOf(data.trips) ?? EMPTY
  const vouchers = valueOf(data.vouchers) ?? EMPTY
  const redemptions = valueOf(data.redemptions) ?? EMPTY
  const factors = valueOf(data.factors) ?? EMPTY
  const merchants = valueOf(data.merchants) ?? EMPTY
  const overview = valueOf(data.overview)
  const sourceOf = (key: CollectionKey): Source =>
    data[key].status === 'loading' ? 'loading' : data[key].status === 'error' ? 'error' : session ? 'live' : 'demo'
  const counts: Partial<Record<Tab, number>> = {
    users: valueOf(data.users)?.length,
    vouchers: valueOf(data.vouchers)?.filter((v) => !v.is_archived).length,
    redemptions: valueOf(data.redemptions)?.length,
    trips: valueOf(data.trips)?.length,
    factors: valueOf(data.factors)?.length,
  }

  const notices: Notice[] = useMemo(() => {
    const items: Notice[] = []
    for (const row of redemptions.slice(0, 6))
      items.push({
        id: `r${row.id}`,
        time: row.redeemed_at,
        at: instant(row.redeemed_at),
        icon: Gift,
        title: `${row.user_name} redeemed ${row.voucher_title}`,
        text: `−${formatNumber(row.credits)} credits`,
        open: () => setDrawer({ type: 'voucher', id: row.voucher_id }),
      })
    const recent = [...users].filter((u) => u.created_at).sort((a, b) => instant(b.created_at!) - instant(a.created_at!))
    for (const user of recent.slice(0, 4))
      items.push({
        id: `u${user.id}`,
        time: user.created_at!,
        at: instant(user.created_at!),
        icon: UserRound,
        title: `New account: ${user.full_name}`,
        text: user.email,
        open: () => setDrawer({ type: 'user', id: user.id }),
      })
    const soon = inDays(lastSync, 7)
    for (const voucher of vouchers)
      if (!voucher.is_archived && voucher.status === 'pending' && voucher.expires_at && new Date(voucher.expires_at).getTime() < soon)
        items.push({
          id: `v${voucher.id}`,
          time: voucher.expires_at,
          at: instant(voucher.expires_at),
          icon: TimerOff,
          title: `${voucher.title} expires soon`,
          text: voucher.availability_label,
          open: () => setDrawer({ type: 'voucher', id: voucher.id }),
        })
    return items.sort((a, b) => b.at - a.at).slice(0, 10)
  }, [redemptions, users, vouchers, lastSync])
  const unread = notices.filter((notice) => notice.at > seen).length

  const closeMenu = useCallback(() => setMenu(null), [])
  const profileRef = useDismiss<HTMLDivElement>(menu === 'profile', closeMenu)
  const bellRef = useDismiss<HTMLDivElement>(menu === 'notifications', closeMenu)

  const markRead = () => {
    const latest = notices.reduce((max, notice) => Math.max(max, notice.at), seen)
    setSeen(latest)
    try {
      localStorage.setItem(SEEN_KEY, String(latest))
    } catch {
      // storage blocked: the badge just comes back after a reload
    }
  }

  const displayName = profile.full_name || profile.email
  const selfRow = users.find((user) => user.id === selfId)
  const anyError = COLLECTIONS.some((key) => data[key].status === 'error')

  const tabContent = (() => {
    const viewKey = `${tab}-${filter.key}`
    const props = { nav, filter: filter.value }
    switch (tab) {
      case 'users':
        return <UsersView key={viewKey} {...props} data={data.users} source={sourceOf('users')} reload={() => void load(['users'])} />
      case 'vouchers':
        return (
          <VouchersView
            key={viewKey}
            {...props}
            data={data.vouchers}
            merchants={merchants}
            source={sourceOf('vouchers')}
            reload={() => void load(['vouchers', 'merchants'])}
          />
        )
      case 'redemptions':
        return (
          <RedemptionsView
            key={viewKey}
            {...props}
            data={data.redemptions}
            vouchers={vouchers}
            backend={backend}
            source={sourceOf('redemptions')}
            reload={() => void load(['redemptions'])}
            onCodeChanged={(message) => {
              notify(message)
              void load(['redemptions', 'merchants'])
            }}
          />
        )
      case 'trips':
        return <TripsView key={viewKey} {...props} data={data.trips} source={sourceOf('trips')} reload={() => void load(['trips'])} />
      case 'factors':
        return <FactorsView key={viewKey} nav={nav} data={data.factors} source={sourceOf('factors')} reload={() => void load(['factors'])} />
      case 'analytics':
        return (
          <AnalyticsView
            key={viewKey}
            nav={nav}
            data={data.overview}
            source={sourceOf('overview')}
            health={health}
            reload={() => void load(['overview'])}
            recheck={() => {
              setHealth({ status: 'checking' })
              void ping()
            }}
          />
        )
    }
  })()

  return (
    <div className="admin-portal">
      <div className="dashboard">
        <header className="utility-header">
          <button type="button" className="logo-lockup logo-button" title="Back to Users" onClick={() => go('users', {}, false)}>
            <span className="logo-mark">
              <Leaf size={23} strokeWidth={2.5} />
            </span>
            <span>
              <strong>Carbon Tracker</strong>
              <small>Admin Console</small>
            </span>
          </button>
          <div className="utility-actions">
            <button
              type="button"
              className={`environment ${health.status === 'live' ? 'connected' : health.status === 'checking' ? 'partial' : 'unavailable'}`}
              title={`${API_BASE_URL} · click for system health`}
              onClick={() => {
                go('analytics')
                void ping()
              }}
            >
              <i /> {!session ? 'Demo mode' : health.status === 'live' ? 'System live' : health.status === 'checking' ? 'Connecting…' : 'API offline'}
            </button>

            <div className="menu-anchor" ref={bellRef}>
              <button
                type="button"
                className="notification-button"
                aria-label={`Notifications${unread ? ` (${unread} new)` : ''}`}
                aria-expanded={menu === 'notifications'}
                onClick={() => setMenu(menu === 'notifications' ? null : 'notifications')}
              >
                <Bell size={19} />
                {unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
              </button>
              {menu === 'notifications' && (
                <div className="popover notifications" role="menu">
                  <header>
                    <b>Recent activity</b>
                    <button type="button" className="text-link" disabled={unread === 0} onClick={markRead}>
                      Mark all as read
                    </button>
                  </header>
                  {notices.length === 0 && <p className="muted-cell">Nothing new yet.</p>}
                  {notices.map((notice) => {
                    const Icon = notice.icon
                    return (
                      <button
                        type="button"
                        role="menuitem"
                        key={notice.id}
                        className={notice.at > seen ? 'unread' : ''}
                        onClick={() => {
                          setMenu(null)
                          notice.open()
                        }}
                      >
                        <span className="ledger-icon">
                          <Icon size={15} />
                        </span>
                        <span>
                          <b>{notice.title}</b>
                          <small>
                            {notice.text} · {formatDateTime(notice.time)}
                          </small>
                        </span>
                      </button>
                    )
                  })}
                  <footer>
                    <button type="button" className="text-link" onClick={() => go('redemptions')}>
                      All redemptions →
                    </button>
                  </footer>
                </div>
              )}
            </div>

            <div className="menu-anchor" ref={profileRef}>
              <button
                type="button"
                className="admin-profile"
                aria-expanded={menu === 'profile'}
                onClick={() => setMenu(menu === 'profile' ? null : 'profile')}
              >
                <span className="admin-avatar">{initialsOf(displayName)}</span>
                <span>
                  <strong>{displayName}</strong>
                  <small>{session ? 'Administrator' : 'Demo mode'}</small>
                </span>
                <ChevronDown size={15} className={menu === 'profile' ? 'flip' : ''} />
              </button>
              {menu === 'profile' && (
                <div className="popover profile-menu" role="menu">
                  <header>
                    <b>{displayName}</b>
                    <small>{profile.email}</small>
                  </header>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selfRow}
                    onClick={() => {
                      setMenu(null)
                      setDrawer({ type: 'user', id: selfId })
                    }}
                  >
                    <UserRound size={15} /> My account
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(null)
                      setDialog({ type: 'password', user: { id: selfId, full_name: displayName, email: profile.email } })
                    }}
                  >
                    <KeyRound size={15} /> Change my password
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(null)
                      void load()
                    }}
                  >
                    <RefreshCw size={15} /> Reload all data
                  </button>
                  <button type="button" role="menuitem" className="danger" onClick={onSignOut}>
                    <LogOut size={15} /> {session ? 'Sign out' : 'Leave demo'}
                  </button>
                </div>
              )}
            </div>

            <button type="button" className="logout-button" aria-label="Sign out" title={session ? 'Sign out' : 'Leave demo'} onClick={onSignOut}>
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <main>
          <div className="page-title">
            <div>
              <span className="page-kicker">
                <ShieldCheck size={14} /> Administration
              </span>
              <h1>Admin Dashboard</h1>
              <p>Manage users, vouchers, trips, emission factors and platform analytics</p>
            </div>
            <button
              type="button"
              className={`updated ${!session ? 'partial' : anyError || health.status === 'offline' ? 'unavailable' : 'connected'}`}
              title="Reload all data"
              disabled={syncing}
              onClick={() => void load()}
            >
              {session && !anyError ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
              <span>
                {syncing ? 'Syncing…' : !session ? 'Demo data · not saved' : anyError ? 'Some data failed to load' : 'Data synced'}
                <small>{lastSync ? `Updated ${lastSync.toLocaleTimeString()} · click to reload` : 'Loading…'}</small>
              </span>
              <RefreshCw size={15} className={syncing ? 'spin' : ''} />
            </button>
          </div>

          {!session && (
            <p className="data-note">
              <CircleAlert size={15} />
              You are exploring with demo data. Everything works, but nothing is sent to the backend and changes are lost on
              reload.
              <button type="button" className="text-link" onClick={onSignOut}>
                Sign in for live data
              </button>
            </p>
          )}

          <section className="kpi-grid">
            <KpiCard
              icon={Users}
              title="Total users"
              value={overview ? formatNumber(overview.total_users) : '…'}
              detail={overview ? `${formatNumber(overview.active_users)} active · +${overview.new_users_this_month} this month` : ''}
              color="green"
              action="Manage users"
              onClick={() => go('users', {}, true)}
            />
            <KpiCard
              icon={Leaf}
              title="CO₂ saved (kg)"
              value={overview ? formatNumber(overview.co2_saved_kg, 1) : '…'}
              detail={overview ? `${formatNumber(overview.total_trips)} trips · ${formatNumber(overview.total_distance_km, 1)} km` : ''}
              color="blue"
              action="See trips"
              onClick={() => go('trips', {}, true)}
            />
            <KpiCard
              icon={Trophy}
              title="Credits issued"
              value={overview ? formatNumber(overview.credits_issued) : '…'}
              detail={
                overview ? `${formatNumber(overview.credits_redeemed)} spent · ${signed(overview.credits_adjusted)} adjusted` : ''
              }
              color="gold"
              action="Analytics"
              onClick={() => go('analytics', {}, true)}
            />
            <KpiCard
              icon={Gift}
              title="Vouchers redeemed"
              value={overview ? formatNumber(overview.vouchers_redeemed) : '…'}
              detail={`${formatNumber(vouchers.filter((v) => !v.is_archived && v.status === 'pending').length)} vouchers available`}
              color="purple"
              action="Redemptions"
              onClick={() => go('redemptions', {}, true)}
            />
          </section>

          <nav className="tab-shell" aria-label="Dashboard sections" ref={tabBarRef}>
            {TABS.map((item) => {
              const Icon = tabIcons[item.id]
              return (
                <button
                  type="button"
                  className={tab === item.id ? 'active' : ''}
                  aria-current={tab === item.id ? 'page' : undefined}
                  key={item.id}
                  onClick={() => go(item.id)}
                >
                  <Icon size={17} />
                  {item.label}
                  {counts[item.id] !== undefined && <em>{formatNumber(counts[item.id]!)}</em>}
                </button>
              )
            })}
          </nav>

          {tabContent}

          <footer className="dashboard-footer">
            <span>Carbon Tracker Admin Console</span>
            <span>{session ? `Live from carbon_backend · ${API_BASE_URL}` : 'Demo mode · changes are not saved'}</span>
          </footer>
        </main>

        {drawer?.type === 'user' && (
          <UserDrawer
            key={drawer.id}
            user={users.find((user) => user.id === drawer.id)}
            backend={backend}
            version={version}
            trips={trips}
            redemptions={redemptions}
            nav={nav}
            close={() => setDrawer(null)}
          />
        )}
        {drawer?.type === 'voucher' && (
          <VoucherDrawer
            voucher={vouchers.find((voucher) => voucher.id === drawer.id)}
            redemptions={redemptions}
            nav={nav}
            close={() => setDrawer(null)}
          />
        )}
        {drawer?.type === 'merchants' && (
          <MerchantsPanel merchants={merchants} nav={nav} initialQuery={drawer.query} close={() => setDrawer(null)} />
        )}
        {drawer?.type === 'trip' && <TripDrawer trip={trips.find((trip) => trip.id === drawer.id)} nav={nav} close={() => setDrawer(null)} />}

        {dialog?.type === 'user' && (
          <UserDialog
            user={dialog.user}
            users={users}
            isSelf={dialog.user?.id === selfId}
            close={close}
            save={(input) => {
              const existing = dialog.user
              return change(
                async () => {
                  if (!existing) {
                    const created = await backend.createUser(input)
                    setDrawer({ type: 'user', id: created.id })
                  } else {
                    await backend.updateUser(existing.id, {
                      full_name: input.full_name,
                      email: input.email,
                      role: input.role,
                      is_active: input.is_active,
                    })
                  }
                },
                ['users', 'trips', 'redemptions'],
                existing ? `${input.full_name} was updated.` : `${input.full_name} was added.`,
              )
            }}
          />
        )}
        {dialog?.type === 'credits' && (
          <CreditDialog
            user={dialog.user}
            close={close}
            save={(amount, reason) =>
              change(
                () => backend.adjustCredits(dialog.user.id, amount, reason),
                ['users'],
                `${amount > 0 ? 'Added' : 'Removed'} ${formatNumber(Math.abs(amount))} credits ${amount > 0 ? 'to' : 'from'} ${dialog.user.full_name}.`,
              )
            }
          />
        )}
        {dialog?.type === 'password' && (
          <PasswordDialog
            user={dialog.user}
            isSelf={dialog.user.id === selfId}
            close={close}
            save={(password) =>
              change(
                () => backend.setPassword(dialog.user.id, password),
                [],
                dialog.user.id === selfId ? 'Your password was changed.' : `New password set for ${dialog.user.full_name}.`,
              )
            }
          />
        )}
        {dialog?.type === 'toggle-user' && (
          <ConfirmDialog
            icon={<Power size={22} />}
            tone={dialog.user.is_active ? 'danger' : 'primary'}
            title={dialog.user.is_active ? `Disable ${dialog.user.full_name}?` : `Enable ${dialog.user.full_name}?`}
            text={
              dialog.user.is_active
                ? 'The account is signed out of the mobile app at once and cannot sign in until it is enabled again. Its data is kept.'
                : 'The account can sign in to the mobile app again.'
            }
            confirmLabel={dialog.user.is_active ? 'Disable account' : 'Enable account'}
            close={close}
            confirm={() =>
              change(
                () => backend.updateUser(dialog.user.id, { is_active: !dialog.user.is_active }),
                ['users'],
                `${dialog.user.full_name} was ${dialog.user.is_active ? 'disabled' : 'enabled'}.`,
              )
            }
          />
        )}
        {dialog?.type === 'delete-user' && (
          <ConfirmDialog
            icon={<Trash2 size={22} />}
            title={`Delete ${dialog.user.full_name}?`}
            text="The account and all of its trips, credits and voucher redemptions are permanently removed. To keep the data, disable the account instead."
            confirmLabel="Delete account"
            busyLabel="Deleting…"
            close={close}
            confirm={() =>
              change(
                async () => {
                  await backend.deleteUser(dialog.user.id)
                  setDrawer(null)
                },
                ['users', 'trips', 'redemptions', 'vouchers'],
                `${dialog.user.full_name} was deleted.`,
              )
            }
          />
        )}
        {dialog?.type === 'voucher' && (
          <VoucherDialog
            voucher={dialog.voucher}
            categories={vouchers.map((v) => v.category).filter((c): c is string => Boolean(c))}
            merchants={merchants}
            close={close}
            save={(input, newMerchant) => {
              const existing = dialog.voucher
              return change(
                async () => {
                  // A new merchant code typed in the form: create that merchant first, then link the voucher to it.
                  // If the voucher then fails, the merchant already exists and a retry simply finds it.
                  if (newMerchant) await backend.createMerchant(newMerchant)
                  if (existing) await backend.updateVoucher(existing.id, input)
                  else {
                    const created = await backend.createVoucher(input)
                    setDrawer({ type: 'voucher', id: created.id })
                  }
                },
                ['vouchers', 'redemptions', 'merchants'],
                `${existing ? `${input.title} was updated` : `${input.title} was added to the catalog`}${
                  newMerchant ? ` with new merchant ${newMerchant.name} (${newMerchant.code})` : ''
                }.`,
              )
            }}
          />
        )}
        {dialog?.type === 'expire-voucher' && (
          <ConfirmDialog
            icon={<TimerOff size={22} />}
            title={`Expire ${dialog.voucher.title}?`}
            text="It stays in the catalog marked as expired and can no longer be redeemed. You can make it available again later."
            confirmLabel="Expire now"
            close={close}
            confirm={() => change(() => backend.expireVoucher(dialog.voucher.id), ['vouchers'], `${dialog.voucher.title} has expired.`)}
          />
        )}
        {dialog?.type === 'reactivate-voucher' && (
          <ConfirmDialog
            icon={<TimerReset size={22} />}
            tone="primary"
            title={`Make ${dialog.voucher.title} available?`}
            text={
              isPast(dialog.voucher.expires_at)
                ? 'Its expiry date has passed, so the date is removed. Edit the voucher afterwards to set a new one.'
                : 'Users can redeem it again.'
            }
            confirmLabel="Make available"
            close={close}
            confirm={() =>
              change(
                () =>
                  backend.updateVoucher(dialog.voucher.id, {
                    status: 'pending',
                    ...(isPast(dialog.voucher.expires_at) ? { expires_at: null } : {}),
                  }),
                ['vouchers'],
                `${dialog.voucher.title} is available again.`,
              )
            }
          />
        )}
        {dialog?.type === 'archive-voucher' && (
          <ConfirmDialog
            icon={<Archive size={22} />}
            title={`Archive ${dialog.voucher.title}?`}
            text="It disappears from the app catalog and cannot be redeemed. Users who already redeemed it keep it and nothing is refunded. You can restore it from the Archived filter."
            confirmLabel="Archive voucher"
            close={close}
            confirm={() => change(() => backend.archiveVoucher(dialog.voucher.id), ['vouchers'], `${dialog.voucher.title} was archived.`)}
          />
        )}
        {dialog?.type === 'restore-voucher' && (
          <ConfirmDialog
            icon={<ArchiveRestore size={22} />}
            tone="primary"
            title={`Restore ${dialog.voucher.title}?`}
            text="It is shown in the app catalog again with its current status and price."
            confirmLabel="Restore voucher"
            close={close}
            confirm={() =>
              change(() => backend.updateVoucher(dialog.voucher.id, { is_archived: false }), ['vouchers'], `${dialog.voucher.title} was restored.`)
            }
          />
        )}
        {dialog?.type === 'merchant' && (
          <MerchantDialog
            merchant={dialog.merchant}
            merchants={merchants}
            close={close}
            save={(input) => {
              const existing = dialog.merchant
              return change(
                () => (existing ? backend.updateMerchant(existing.id, input) : backend.createMerchant(input)),
                ['merchants', 'vouchers', 'redemptions'],
                existing ? `${input.name} was updated.` : `${input.name} (${input.code}) was added.`,
              )
            }}
          />
        )}
        {dialog?.type === 'toggle-merchant' && (
          <ConfirmDialog
            icon={<Power size={22} />}
            tone={dialog.merchant.is_active ? 'danger' : 'primary'}
            title={dialog.merchant.is_active ? `Deactivate ${dialog.merchant.name}?` : `Activate ${dialog.merchant.name}?`}
            text={
              dialog.merchant.is_active
                ? `Its ${formatNumber(dialog.merchant.voucher_count)} voucher(s) leave the app catalog and cannot be redeemed, and no new vouchers can use ${dialog.merchant.code}. Codes users already have can still be checked and used.`
                : 'Its vouchers return to the app catalog and can be redeemed again.'
            }
            confirmLabel={dialog.merchant.is_active ? 'Deactivate' : 'Activate'}
            close={close}
            confirm={() =>
              change(
                () => backend.updateMerchant(dialog.merchant.id, { is_active: !dialog.merchant.is_active }),
                ['merchants', 'vouchers'],
                `${dialog.merchant.name} was ${dialog.merchant.is_active ? 'deactivated' : 'activated'}.`,
              )
            }
          />
        )}
        {dialog?.type === 'delete-merchant' && (
          <ConfirmDialog
            icon={<Trash2 size={22} />}
            title={`Delete ${dialog.merchant.name}?`}
            text={
              dialog.merchant.voucher_count > 0 || dialog.merchant.redemption_count > 0
                ? 'This merchant has vouchers, so it cannot be deleted. Deactivate it instead: issued codes keep working.'
                : `${dialog.merchant.code} is removed permanently. No voucher uses it.`
            }
            confirmLabel="Delete merchant"
            busyLabel="Deleting…"
            close={close}
            confirm={() => change(() => backend.deleteMerchant(dialog.merchant.id), ['merchants'], `${dialog.merchant.name} was deleted.`)}
          />
        )}
        {dialog?.type === 'factor' && (
          <FactorDialog
            factor={dialog.factor}
            factors={factors}
            close={close}
            save={(mode, value) =>
              change(() => backend.saveFactor(mode, value), ['factors'], dialog.factor ? `${mode} factor was updated.` : `${mode} factor was added.`)
            }
          />
        )}
        {dialog?.type === 'delete-factor' && (
          <ConfirmDialog
            icon={DEFAULT_MODES.has(dialog.factor.mode) ? <RefreshCw size={22} /> : <Trash2 size={22} />}
            title={DEFAULT_MODES.has(dialog.factor.mode) ? `Reset ${dialog.factor.mode}?` : `Delete ${dialog.factor.mode}?`}
            text={
              DEFAULT_MODES.has(dialog.factor.mode)
                ? 'The custom value is removed and the built-in value is used for new trips again.'
                : 'Trips with this mode can no longer be logged until a factor is added again.'
            }
            confirmLabel={DEFAULT_MODES.has(dialog.factor.mode) ? 'Reset to built-in' : 'Delete factor'}
            close={close}
            confirm={() =>
              change(
                () => backend.deleteFactor(dialog.factor.mode),
                ['factors'],
                DEFAULT_MODES.has(dialog.factor.mode) ? `${dialog.factor.mode} was reset.` : `${dialog.factor.mode} factor was removed.`,
              )
            }
          />
        )}

        {toast && (
          <div className={`toast ${toast.error ? 'error' : ''}`} role="status">
            {toast.error ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
            {toast.text}
            <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
