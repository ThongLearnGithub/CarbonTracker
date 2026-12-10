// In-memory stand-in for carbon_backend, used by "Explore with demo data".
// It follows the same rules as the real API (see carbon_backend/app/services/admin_service.py),
// so every screen and action works the same way. Nothing is sent anywhere and changes are lost on reload.
import {
  ApiError,
  type AdminOverview,
  type AdminTrip,
  type AdminUser,
  type AdminVoucher,
  type AdminWallet,
  type AdminWalletEntry,
  type Backend,
  type EmissionFactor,
  type Merchant,
  type MerchantInput,
  type Redemption,
  type Role,
  type SessionUser,
  type VoucherStatus,
  type WalletEntryKind,
} from './api'

type DemoUser = { id: number; email: string; full_name: string; role: Role; is_active: boolean; created_at: string }
type DemoTrip = { id: number; user_id: number; date: string; distance_km: number; mode: string; credits: number }
type DemoEntry = {
  id: number
  user_id: number
  delta: number
  timestamp: string
  trip_id: number | null
  voucher_id: number | null
  admin_id: number | null
  note: string
}
type DemoVoucher = Omit<AdminVoucher, 'availability_label' | 'redemption_count' | 'credits_spent' | 'merchant_code' | 'merchant_name'>
type DemoRedemption = {
  id: number
  user_id: number
  voucher_id: number
  credits: number
  redeemed_at: string
  code: string
  used_at: string | null
  used_by_id: number | null
}
type DemoMerchant = Omit<Merchant, 'voucher_count' | 'redemption_count' | 'used_count'>

const UNIT = 'kg CO₂/km'
// Same rules as carbon_backend/app/services/carbon_metrics.py.
const BASELINE_FACTOR = 0.5
const NO_SAVINGS_MODES = new Set(['Petrol Car', 'Petrol Motorbike', 'Car', 'Motorbike'])
const DEFAULT_FACTORS: Record<string, number> = {
  Walking: 0,
  Bicycle: 0,
  'E-Bus': 0.05,
  Bus: 0.1,
  'Petrol Bus': 0.1,
  Car: 0.113,
  'Petrol Car': 0.113,
  'E-Motorbike': 0.02,
  Motorbike: 0.04,
  'Petrol Motorbike': 0.04,
  'E-Car': 0.07,
}
const TRIP_MODES = ['E-Bus', 'Bicycle', 'Walking', 'Metro', 'E-Motorbike', 'Petrol Car', 'E-Car', 'Petrol Motorbike']

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const localStamp = (date: Date) =>
  `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
const daysAgo = (days: number, hour = 9) => {
  const date = new Date()
  date.setHours(hour, (days * 7) % 60, 0, 0)
  date.setDate(date.getDate() - days)
  return date
}
// Same rules as carbon_backend/app/services/voucher_service.py.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const OWN_CODE_PREFIX = 'CT'
const MERCHANT_CODE = /^[A-Z0-9][A-Z0-9_-]{1,19}$/
const normalizeCode = (code: string) => code.replace(/\s+/g, '').toUpperCase()
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits
const clone = <T>(value: T): T => structuredClone(value)
const pause = () => new Promise<void>((resolve) => window.setTimeout(resolve, 120))

const names: [string, string][] = [
  ['Admin Manager', 'admin@carbontracker.vn'],
  ['Khoa Mai', 'khoa@gmail.com'],
  ['Jane Smith', 'jane.smith@gmail.com'],
  ['Mike Johnson', 'mike.j@gmail.com'],
  ['Sarah Wilson', 'sarah.w@gmail.com'],
  ['Tom Brown', 'tom.brown@gmail.com'],
  ['Nguyễn Văn An', 'an.nguyen@gmail.com'],
  ['Trần Thị Bình', 'binh.tran@gmail.com'],
  ['Lê Hoàng Cường', 'cuong.le@gmail.com'],
  ['Phạm Minh Đức', 'duc.pham@gmail.com'],
  ['Võ Thu Hà', 'ha.vo@gmail.com'],
  ['Đặng Quốc Huy', 'huy.dang@gmail.com'],
  ['Bùi Ngọc Lan', 'lan.bui@gmail.com'],
  ['Hoàng Gia Long', 'long.hoang@gmail.com'],
  ['Ngô Thanh Mai', 'mai.ngo@gmail.com'],
  ['Đỗ Tuấn Nam', 'nam.do@gmail.com'],
  ['Emily Davis', 'emily.davis@gmail.com'],
  ['David Lee', 'david.lee@gmail.com'],
  ['Lisa Chen', 'lisa.chen@gmail.com'],
  ['Huỳnh Khánh Linh', 'linh.huynh@gmail.com'],
]

/** The administrator the demo console is "signed in" as. */
export const demoAdmin: SessionUser = { id: 1, email: names[0][1], full_name: names[0][0], role: 'admin' }

function seed() {
  let state = 7
  const random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }

  const users: DemoUser[] = names.map(([full_name, email], index) => ({
    id: index + 1,
    email,
    full_name,
    role: index === 0 ? 'admin' : index === 5 ? 'merchant' : 'user',
    is_active: ![3, 8, 13, 17].includes(index),
    created_at: localStamp(daysAgo(index === 0 ? 260 : Math.floor(random() * 220) + (index > 16 ? 0 : 20))),
  }))

  const merchants: DemoMerchant[] = [
    ['CF001', 'Green Bean Coffee', 'Khanh · 0901 234 567', '12 Le Loi, District 1, HCMC', true],
    ['BK002', 'Saigon Bike Repair', 'bike@saigonbike.vn', '45 Nguyen Trai, District 5, HCMC', true],
    ['EM003', 'EcoMart', '028 3822 1111', '8 Pasteur, District 3, HCMC', true],
    ['OLD01', 'Old Partner Shop', '', '', false],
  ].map(([code, name, contact, address, active], index) => ({
    id: index + 1,
    code: code as string,
    name: name as string,
    contact: contact as string,
    address: address as string,
    is_active: active as boolean,
    created_at: localStamp(daysAgo(240 - index * 30)),
  }))
  // voucher index -> merchant id
  const voucherMerchant: Record<number, number> = { 0: 1, 5: 3, 6: 2 }

  const vouchers: DemoVoucher[] = [
    ['50% Off Coffee', 'Apply at partner coffee shops in the city center.', 500, 'shopping', 4.8, 12, false, false],
    ['Free Bus Ticket', 'One-day free ticket for e-bus lines.', 300, 'transport', 4.8, null, false, false],
    ['Plant a Tree', 'We plant a tree in your name.', 200, 'green', 5.0, null, false, false],
    ['Ocean Cleanup Donation', '$10 donation to ocean cleanup initiatives.', 100, 'charity', 4.9, 30, false, false],
    ['Metro Week Pass', 'Seven days of unlimited metro rides.', 900, 'transport', 4.7, 3, false, false],
    ['Reusable Bottle', 'A stainless steel bottle from a local partner.', 350, 'shopping', 4.5, null, true, false],
    ['Bike Repair Voucher', 'Free tune-up at partner bike shops.', 400, 'transport', 4.6, null, false, true],
  ].map(([title, description, credits, category, rating, expiresInDays, expired, archived], index) => {
    const expires = typeof expiresInDays === 'number' ? new Date(Date.now() + expiresInDays * 86_400_000) : null
    if (expires) expires.setHours(23, 59, 0, 0)
    return {
      id: index + 1,
      title: title as string,
      description: description as string,
      credits: credits as number,
      category: category as string,
      rating: rating as number,
      availability: 'Always available',
      expires_at: expires ? localStamp(expires) : null,
      status: (expired ? 'expired' : 'pending') as VoucherStatus,
      is_archived: archived as boolean,
      created_at: localStamp(daysAgo(200 - index * 20)),
      merchant_id: voucherMerchant[index] ?? null,
    }
  })

  const trips: DemoTrip[] = []
  const entries: DemoEntry[] = []
  const redemptions: DemoRedemption[] = []
  let entryId = 1

  for (let index = 0; index < 160; index += 1) {
    const user = users[1 + Math.floor(random() * (users.length - 1))]
    const mode = TRIP_MODES[Math.floor(random() * TRIP_MODES.length)]
    const distance = round(mode === 'Walking' ? 1 + random() * 5 : mode === 'Bicycle' ? 2 + random() * 12 : 3 + random() * 22, 1)
    const day = Math.floor(random() * 175)
    const factor = mode === 'Metro' ? 0.03 : DEFAULT_FACTORS[mode]
    const credits = NO_SAVINGS_MODES.has(mode) ? 0 : Math.floor(Math.max(0, BASELINE_FACTOR - factor) * distance + 0.5)
    const trip: DemoTrip = { id: index + 1, user_id: user.id, date: localDate(daysAgo(day)), distance_km: distance, mode, credits }
    trips.push(trip)
    if (credits > 0)
      entries.push({
        id: entryId++,
        user_id: user.id,
        delta: credits,
        timestamp: localStamp(daysAgo(day, 18)),
        trip_id: trip.id,
        voucher_id: null,
        admin_id: null,
        note: 'Trip credits',
      })
  }

  // Trips alone earn a few dozen credits per user, less than the cheapest voucher (100). A launch bonus,
  // dated before every redemption, lets the demo users redeem vouchers, so Redemptions and codes have data.
  for (const user of users.slice(1)) {
    entries.push({
      id: entryId++,
      user_id: user.id,
      delta: 600,
      timestamp: localStamp(daysAgo(150, 10)),
      trip_id: null,
      voucher_id: null,
      admin_id: demoAdmin.id,
      note: 'Admin adjustment: Launch campaign bonus',
    })
  }

  const balance = (userId: number) => entries.filter((e) => e.user_id === userId).reduce((sum, e) => sum + e.delta, 0)
  for (let index = 0; index < 34; index += 1) {
    const user = users[1 + Math.floor(random() * (users.length - 1))]
    const voucher = vouchers[Math.floor(random() * 5)]
    if (balance(user.id) < voucher.credits) continue
    if (redemptions.some((r) => r.user_id === user.id && r.voucher_id === voucher.id)) continue
    const day = Math.floor(random() * 120)
    const stamp = localStamp(daysAgo(day, 12))
    const merchant = merchants.find((m) => m.id === voucher.merchant_id)
    const code = `${merchant?.code ?? OWN_CODE_PREFIX}-${Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]).join('')}`
    // Older codes of partner shops have mostly been used at the counter.
    const used = merchant !== undefined && day > 10 && random() < 0.7
    redemptions.push({
      id: redemptions.length + 1,
      user_id: user.id,
      voucher_id: voucher.id,
      credits: voucher.credits,
      redeemed_at: stamp,
      code,
      used_at: used ? localStamp(daysAgo(day - 2, 16)) : null,
      used_by_id: used ? 1 : null,
    })
    entries.push({
      id: entryId++,
      user_id: user.id,
      delta: -voucher.credits,
      timestamp: stamp,
      trip_id: null,
      voucher_id: voucher.id,
      admin_id: null,
      note: `Redeemed ${voucher.title}`,
    })
  }

  for (const [userId, delta, reason] of [
    [2, 250, 'Welcome bonus'],
    [7, 100, 'Compensation for a lost trip'],
    [11, -50, 'Duplicate trip removed'],
  ] as const) {
    entries.push({
      id: entryId++,
      user_id: userId,
      delta,
      timestamp: localStamp(daysAgo(userId * 3, 15)),
      trip_id: null,
      voucher_id: null,
      admin_id: demoAdmin.id,
      note: `Admin adjustment: ${reason}`,
    })
  }

  return { users, trips, entries, vouchers, redemptions, merchants, factors: new Map<string, number>([['Metro', 0.03]]) }
}

export function createDemoBackend(): Backend {
  const db = seed()
  const nextId = (rows: { id: number }[]) => rows.reduce((max, row) => Math.max(max, row.id), 0) + 1
  const fail = (message: string, status = 400): never => {
    throw new ApiError(message, status)
  }

  const factorOf = (mode: string) => db.factors.get(mode) ?? DEFAULT_FACTORS[mode] ?? 0
  const co2 = (trip: DemoTrip) => {
    const emitted = trip.distance_km * factorOf(trip.mode)
    const saved = NO_SAVINGS_MODES.has(trip.mode) ? 0 : Math.max(0, BASELINE_FACTOR - factorOf(trip.mode)) * trip.distance_km
    return { emitted, saved }
  }
  const kindOf = (entry: DemoEntry): WalletEntryKind =>
    entry.voucher_id !== null ? 'voucher_redeemed' : entry.trip_id !== null ? 'trip_earned' : 'admin_adjustment'
  const balanceOf = (userId: number) => db.entries.filter((e) => e.user_id === userId).reduce((sum, e) => sum + e.delta, 0)

  const getUser = (id: number) => db.users.find((user) => user.id === id) ?? fail('User not found', 404)
  const getVoucher = (id: number) => db.vouchers.find((voucher) => voucher.id === id) ?? fail('Voucher not found', 404)
  const getMerchant = (id: number) => db.merchants.find((merchant) => merchant.id === id) ?? fail('Merchant not found', 404)
  const merchantOf = (voucher: DemoVoucher) =>
    voucher.merchant_id === null ? undefined : db.merchants.find((merchant) => merchant.id === voucher.merchant_id)
  const merchantByCode = (code: string) =>
    db.merchants.find((merchant) => merchant.code === code.trim().toUpperCase()) ?? fail(`No merchant with code ${code}`)
  const checkMerchantCode = (code: string, exceptId?: number) => {
    if (!MERCHANT_CODE.test(code)) fail("Merchant code must be 2-20 letters, digits, '-' or '_', starting with a letter or digit", 422)
    if (db.merchants.some((merchant) => merchant.code === code && merchant.id !== exceptId)) fail(`Merchant code ${code} is already used`, 409)
  }

  const userRow = (user: DemoUser): AdminUser => {
    const trips = db.trips.filter((trip) => trip.user_id === user.id)
    return {
      ...user,
      credits_balance: balanceOf(user.id),
      trip_count: trips.length,
      co2_saved_kg: round(trips.reduce((sum, trip) => sum + co2(trip).saved, 0)),
    }
  }

  const statusOf = (voucher: DemoVoucher): VoucherStatus =>
    voucher.status === 'expired' || (voucher.expires_at !== null && new Date(voucher.expires_at) <= new Date())
      ? 'expired'
      : 'pending'
  const labelOf = (voucher: DemoVoucher) => {
    if (statusOf(voucher) === 'expired') return 'Expired'
    if (!voucher.expires_at) return voucher.availability
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const end = new Date(voucher.expires_at)
    end.setHours(0, 0, 0, 0)
    const days = Math.round((end.getTime() - today.getTime()) / 86_400_000)
    return days <= 0 ? 'Expires today' : days === 1 ? '1 day left' : `${days} days left`
  }
  const voucherRow = (voucher: DemoVoucher): AdminVoucher => {
    const used = db.redemptions.filter((r) => r.voucher_id === voucher.id)
    const merchant = merchantOf(voucher)
    return {
      ...voucher,
      merchant_code: merchant?.code ?? null,
      merchant_name: merchant?.name ?? null,
      status: statusOf(voucher),
      availability_label: labelOf(voucher),
      redemption_count: used.length,
      credits_spent: used.reduce((sum, r) => sum + r.credits, 0),
    }
  }

  const redemptionRow = (redemption: DemoRedemption): Redemption => {
    const user = getUser(redemption.user_id)
    const voucher = getVoucher(redemption.voucher_id)
    const merchant = merchantOf(voucher)
    return {
      ...redemption,
      used_by_email: redemption.used_by_id === null ? null : (db.users.find((u) => u.id === redemption.used_by_id)?.email ?? null),
      voucher_title: voucher.title,
      category: voucher.category,
      merchant_id: merchant?.id ?? null,
      merchant_code: merchant?.code ?? null,
      merchant_name: merchant?.name ?? null,
      user_name: user.full_name,
      user_email: user.email,
    }
  }
  const findCode = (code: string) =>
    db.redemptions.find((redemption) => redemption.code === normalizeCode(code)) ?? fail('No voucher code like this was issued', 404)

  const merchantRow = (merchant: DemoMerchant): Merchant => {
    const own = db.vouchers.filter((voucher) => voucher.merchant_id === merchant.id)
    const ids = new Set(own.map((voucher) => voucher.id))
    const issued = db.redemptions.filter((redemption) => ids.has(redemption.voucher_id))
    return {
      ...merchant,
      voucher_count: own.filter((voucher) => !voucher.is_archived).length,
      redemption_count: issued.length,
      used_count: issued.filter((redemption) => redemption.used_at !== null).length,
    }
  }

  const tripRow = (trip: DemoTrip): AdminTrip => {
    const user = getUser(trip.user_id)
    const { emitted, saved } = co2(trip)
    return {
      id: trip.id,
      user_id: user.id,
      user_name: user.full_name,
      user_email: user.email,
      date: trip.date,
      distance_km: trip.distance_km,
      transport_modes: [trip.mode],
      credits: trip.credits,
      co2_emitted_kg: round(emitted),
      co2_saved_kg: round(saved),
    }
  }

  const emailTaken = (email: string, exceptId?: number) =>
    db.users.some((user) => user.email.toLowerCase() === email.toLowerCase() && user.id !== exceptId)

  const respond = async <T>(work: () => T): Promise<T> => {
    await pause()
    return clone(work())
  }

  return {
    live: false,

    overview: () =>
      respond((): AdminOverview => {
        const now = new Date()
        const months: { year: number; month: number }[] = []
        for (let back = 5; back >= 0; back -= 1) {
          const date = new Date(now.getFullYear(), now.getMonth() - back, 1)
          months.push({ year: date.getFullYear(), month: date.getMonth() })
        }
        const keyOf = (value: string) => {
          const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
          return `${date.getFullYear()}-${date.getMonth()}`
        }
        const monthly = new Map(months.map((m) => [`${m.year}-${m.month}`, { co2_saved_kg: 0, credits_issued: 0, trips: 0 }]))
        let saved = 0
        let emitted = 0
        for (const trip of db.trips) {
          const result = co2(trip)
          saved += result.saved
          emitted += result.emitted
          const point = monthly.get(keyOf(trip.date))
          if (point) {
            point.co2_saved_kg += result.saved
            point.trips += 1
          }
        }
        let issued = 0
        let redeemed = 0
        let adjusted = 0
        for (const entry of db.entries) {
          const kind = kindOf(entry)
          if (kind === 'trip_earned' && entry.delta > 0) {
            issued += entry.delta
            const point = monthly.get(keyOf(entry.timestamp))
            if (point) point.credits_issued += entry.delta
          } else if (kind === 'voucher_redeemed') redeemed -= entry.delta
          else adjusted += entry.delta
        }
        const categories = new Map<string, number>()
        for (const redemption of db.redemptions) {
          const category = getVoucher(redemption.voucher_id).category ?? 'other'
          categories.set(category, (categories.get(category) ?? 0) + 1)
        }
        const modes = new Map<string, number>()
        for (const trip of db.trips) modes.set(trip.mode, (modes.get(trip.mode) ?? 0) + 1)
        const thisMonth = `${now.getFullYear()}-${now.getMonth()}`
        return {
          total_users: db.users.length,
          active_users: db.users.filter((user) => user.is_active).length,
          new_users_this_month: db.users.filter((user) => keyOf(user.created_at) === thisMonth).length,
          total_trips: db.trips.length,
          total_distance_km: round(db.trips.reduce((sum, trip) => sum + trip.distance_km, 0), 1),
          co2_saved_kg: round(saved),
          co2_emitted_kg: round(emitted),
          credits_issued: issued,
          credits_redeemed: redeemed,
          credits_adjusted: adjusted,
          vouchers_redeemed: db.redemptions.length,
          monthly: months.map((m) => {
            const point = monthly.get(`${m.year}-${m.month}`)!
            return {
              label: new Date(m.year, m.month, 1).toLocaleDateString('en-US', { month: 'short' }),
              co2_saved_kg: round(point.co2_saved_kg),
              credits_issued: point.credits_issued,
              trips: point.trips,
            }
          }),
          voucher_categories: [...categories].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
          modes: [...modes].map(([mode, trips]) => ({ mode, trips })).sort((a, b) => b.trips - a.trips),
        }
      }),

    users: () => respond(() => db.users.map(userRow)),

    createUser: (input) =>
      respond(() => {
        if (emailTaken(input.email)) fail('Email already registered', 409)
        const user: DemoUser = {
          id: nextId(db.users),
          email: input.email,
          full_name: input.full_name,
          role: input.role,
          is_active: input.is_active,
          created_at: localStamp(new Date()),
        }
        db.users.push(user)
        return userRow(user)
      }),

    updateUser: (id, input) =>
      respond(() => {
        const user = getUser(id)
        if (id === demoAdmin.id && ((input.role !== undefined && input.role !== 'admin') || input.is_active === false))
          fail('You cannot remove your own administrator access')
        if (input.email !== undefined && emailTaken(input.email, id)) fail('Email already registered', 409)
        Object.assign(user, Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)))
        return userRow(user)
      }),

    deleteUser: (id) =>
      respond(() => {
        getUser(id)
        if (id === demoAdmin.id) fail('You cannot delete your own account')
        db.users = db.users.filter((user) => user.id !== id)
        db.trips = db.trips.filter((trip) => trip.user_id !== id)
        db.entries = db.entries.filter((entry) => entry.user_id !== id)
        db.redemptions = db.redemptions.filter((redemption) => redemption.user_id !== id)
        for (const entry of db.entries) if (entry.admin_id === id) entry.admin_id = null
        for (const redemption of db.redemptions) if (redemption.used_by_id === id) redemption.used_by_id = null
      }),

    adjustCredits: (id, amount, reason) =>
      respond(() => {
        if (amount === 0) fail('Amount must not be zero')
        const user = getUser(id)
        if (balanceOf(id) + amount < 0) fail('The balance cannot go below zero')
        db.entries.push({
          id: nextId(db.entries),
          user_id: id,
          delta: amount,
          timestamp: localStamp(new Date()),
          trip_id: null,
          voucher_id: null,
          admin_id: demoAdmin.id,
          note: `Admin adjustment: ${reason.trim()}`,
        })
        return userRow(user)
      }),

    wallet: (id) =>
      respond((): AdminWallet => {
        getUser(id)
        const own = db.entries
          .filter((entry) => entry.user_id === id)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.id - b.id)
        let balance = 0
        const totals: Record<WalletEntryKind, number> = { trip_earned: 0, voucher_redeemed: 0, admin_adjustment: 0 }
        const rows: AdminWalletEntry[] = own.map((entry) => {
          const kind = kindOf(entry)
          balance += entry.delta
          totals[kind] += entry.delta
          const voucher = entry.voucher_id === null ? undefined : db.vouchers.find((v) => v.id === entry.voucher_id)
          const author = entry.admin_id === null ? undefined : db.users.find((u) => u.id === entry.admin_id)
          return {
            id: entry.id,
            kind,
            date: entry.timestamp,
            title: voucher ? voucher.title : kind === 'trip_earned' ? 'Trip credits' : entry.note,
            amount: entry.delta,
            balance_after: balance,
            trip_id: entry.trip_id,
            voucher_id: entry.voucher_id,
            admin_email: author?.email ?? null,
          }
        })
        return {
          user_id: id,
          balance_credits: balance,
          credits_earned: totals.trip_earned,
          credits_spent: -totals.voucher_redeemed,
          credits_adjusted: totals.admin_adjustment,
          entries: rows.reverse(),
        }
      }),

    setPassword: (id) =>
      respond(() => {
        getUser(id)
      }),

    trips: () =>
      respond(() =>
        [...db.trips].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).map(tripRow),
      ),

    factors: () =>
      respond((): EmissionFactor[] => {
        const modes = new Set([...Object.keys(DEFAULT_FACTORS), ...db.factors.keys()])
        return [...modes].sort().map((mode) => ({
          mode,
          factor: factorOf(mode),
          unit: UNIT,
          source: db.factors.has(mode) ? 'custom' : 'default',
        }))
      }),

    saveFactor: (mode, factor) =>
      respond((): EmissionFactor => {
        const name = mode.trim()
        if (!name || name.length > 50) fail('Transport mode must be 1-50 characters')
        db.factors.set(name, factor)
        return { mode: name, factor, unit: UNIT, source: 'custom' }
      }),

    deleteFactor: (mode) =>
      respond(() => {
        if (!db.factors.has(mode)) {
          if (mode in DEFAULT_FACTORS) fail('Built-in factors cannot be deleted; set a new value instead')
          fail('Emission factor not found', 404)
        }
        db.factors.delete(mode)
      }),

    vouchers: () => respond(() => db.vouchers.map(voucherRow)),

    createVoucher: ({ merchant_code, ...input }) =>
      respond(() => {
        const merchant = merchant_code ? merchantByCode(merchant_code) : undefined
        if (merchant && !merchant.is_active) fail(`Merchant ${merchant.code} is deactivated`)
        const voucher: DemoVoucher = {
          id: nextId(db.vouchers),
          ...input,
          merchant_id: merchant?.id ?? null,
          title: input.title.trim(),
          description: input.description.trim(),
          status: 'pending',
          is_archived: false,
          created_at: localStamp(new Date()),
        }
        db.vouchers.push(voucher)
        return voucherRow(voucher)
      }),

    updateVoucher: (id, input) =>
      respond(() => {
        const voucher = getVoucher(id)
        for (const [field, value] of Object.entries(input)) {
          if (value === undefined) continue
          if (field === 'merchant_code') {
            if (!value) voucher.merchant_id = null
            else {
              const merchant = merchantByCode(value as string)
              if (merchant.id !== voucher.merchant_id && !merchant.is_active) fail(`Merchant ${merchant.code} is deactivated`)
              voucher.merchant_id = merchant.id
            }
            continue
          }
          if (value === null && field !== 'expires_at' && field !== 'category') continue
          Object.assign(voucher, { [field]: typeof value === 'string' ? value.trim() : value })
        }
        if (!voucher.title) fail('Title must not be empty')
        return voucherRow(voucher)
      }),

    expireVoucher: (id) =>
      respond(() => {
        const voucher = getVoucher(id)
        voucher.status = 'expired'
        return voucherRow(voucher)
      }),

    archiveVoucher: (id) =>
      respond(() => {
        getVoucher(id).is_archived = true
      }),

    redemptions: () =>
      respond((): Redemption[] =>
        [...db.redemptions].sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at) || b.id - a.id).map(redemptionRow),
      ),

    lookupCode: (code) => respond(() => redemptionRow(findCode(code))),

    useCode: (code) =>
      respond(() => {
        const redemption = findCode(code)
        if (redemption.used_at !== null)
          fail(`Code ${redemption.code} was already used on ${redemption.used_at.slice(0, 16).replace('T', ' ')}`, 409)
        redemption.used_at = localStamp(new Date())
        redemption.used_by_id = demoAdmin.id
        return redemptionRow(redemption)
      }),

    undoUseCode: (code) =>
      respond(() => {
        const redemption = findCode(code)
        redemption.used_at = null
        redemption.used_by_id = null
        return redemptionRow(redemption)
      }),

    merchants: () => respond(() => [...db.merchants].sort((a, b) => a.code.localeCompare(b.code)).map(merchantRow)),

    createMerchant: (input: MerchantInput) =>
      respond(() => {
        const code = input.code.trim().toUpperCase()
        checkMerchantCode(code)
        if (!input.name.trim()) fail('Name must not be empty')
        const merchant: DemoMerchant = {
          id: nextId(db.merchants),
          code,
          name: input.name.trim(),
          contact: input.contact.trim(),
          address: input.address.trim(),
          is_active: input.is_active,
          created_at: localStamp(new Date()),
        }
        db.merchants.push(merchant)
        return merchantRow(merchant)
      }),

    updateMerchant: (id, input) =>
      respond(() => {
        const merchant = getMerchant(id)
        const code = input.code === undefined ? merchant.code : input.code.trim().toUpperCase()
        checkMerchantCode(code, id)
        if (input.name !== undefined && !input.name.trim()) fail('Name must not be empty')
        Object.assign(merchant, {
          code,
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.contact !== undefined ? { contact: input.contact.trim() } : {}),
          ...(input.address !== undefined ? { address: input.address.trim() } : {}),
          ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
        })
        return merchantRow(merchant)
      }),

    deleteMerchant: (id) =>
      respond(() => {
        getMerchant(id)
        if (db.vouchers.some((voucher) => voucher.merchant_id === id))
          fail('This merchant has vouchers. Deactivate it instead, so issued codes stay valid')
        db.merchants = db.merchants.filter((merchant) => merchant.id !== id)
      }),
  }
}
