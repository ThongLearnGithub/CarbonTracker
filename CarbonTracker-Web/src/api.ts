// Client for carbon_backend. The admin console signs in with POST /auth/login (or Google through /auth/firebase)
// with an account of role "admin", then calls the /admin endpoints with the returned bearer token.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/+$/, '')

const TIMEOUT_MS = 10_000

/** HTTP error from the backend. status 0 means the backend could not be reached at all. */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS)
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    throw new ApiError(`Cannot reach the backend at ${API_BASE_URL}. Is it running?`, 0)
  } finally {
    window.clearTimeout(timer)
  }

  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(errorMessage(data) ?? `Request failed (HTTP ${response.status})`, response.status)
  }
  return data as T
}

// FastAPI returns {"detail": "..."} for our errors and {"detail": [{msg, loc}, ...]} for validation errors.
function errorMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('detail' in data)) return null
  const detail = (data as { detail: unknown }).detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string; loc?: unknown[] }
    const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : undefined
    return field ? `${String(field)}: ${first.msg ?? 'invalid value'}` : (first.msg ?? null)
  }
  return null
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

// ---------- types (mirror carbon_backend/app/schemas) ----------

export type Role = 'user' | 'admin' | 'merchant'

export type SessionUser = { id: number; email: string; full_name: string; role: Role }

export type LoginResponse = { access_token: string; expires_at: string; user: SessionUser }

export type AdminUser = {
  id: number
  email: string
  full_name: string
  role: Role
  is_active: boolean
  created_at: string | null
  credits_balance: number
  trip_count: number
  co2_saved_kg: number
}

export type AdminUserCreate = {
  email: string
  full_name: string
  role: Role
  is_active: boolean
  /** Optional: enables email + password sign-in. Mobile users normally sign in with Google (Firebase). */
  password?: string
}

export type AdminUserUpdate = Partial<Pick<AdminUserCreate, 'email' | 'full_name' | 'role' | 'is_active'>>

export type WalletEntryKind = 'trip_earned' | 'voucher_redeemed' | 'admin_adjustment'

export type AdminWalletEntry = {
  id: number
  kind: WalletEntryKind
  date: string
  title: string
  amount: number
  balance_after: number
  trip_id: number | null
  voucher_id: number | null
  admin_email: string | null
}

export type AdminWallet = {
  user_id: number
  balance_credits: number
  credits_earned: number
  credits_spent: number
  credits_adjusted: number
  entries: AdminWalletEntry[]
}

export type AdminTrip = {
  id: number
  user_id: number
  user_name: string
  user_email: string
  date: string
  distance_km: number
  transport_modes: string[]
  credits: number
  co2_emitted_kg: number
  co2_saved_kg: number
}

export type EmissionFactor = { mode: string; factor: number; unit: string; source: 'custom' | 'default' }

/** "pending" = available to redeem, "expired" = past its expiry date or expired by an admin. */
export type VoucherStatus = 'pending' | 'expired'

export type AdminVoucher = {
  id: number
  title: string
  description: string
  credits: number
  category: string | null
  rating: number
  availability: string
  availability_label: string
  expires_at: string | null
  status: VoucherStatus
  is_archived: boolean
  created_at: string | null
  merchant_id: number | null
  merchant_code: string | null
  merchant_name: string | null
  redemption_count: number
  credits_spent: number
}

export type VoucherInput = {
  title: string
  description: string
  credits: number
  category: string | null
  rating: number
  availability: string
  /** Local date-time without a zone ("2026-12-31T23:59"), or null for no expiry date. */
  expires_at: string | null
  /** Code of the partner shop ("CF001"), or null for Carbon Tracker's own reward. */
  merchant_code: string | null
}

export type VoucherUpdate = Partial<VoucherInput> & { status?: VoucherStatus; is_archived?: boolean }

export type Redemption = {
  id: number
  redeemed_at: string
  credits: number
  /** What the user shows at the shop, e.g. "CF001-7KQ2M9". */
  code: string
  /** When the shop accepted the code; null = not used yet. */
  used_at: string | null
  used_by_email: string | null
  voucher_id: number
  voucher_title: string
  category: string | null
  merchant_id: number | null
  merchant_code: string | null
  merchant_name: string | null
  user_id: number
  user_name: string
  user_email: string
}

export type Merchant = {
  id: number
  code: string
  name: string
  contact: string
  address: string
  is_active: boolean
  created_at: string | null
  /** Vouchers in the catalog that are not archived. */
  voucher_count: number
  redemption_count: number
  /** Codes the shop has accepted. */
  used_count: number
}

export type MerchantInput = { code: string; name: string; contact: string; address: string; is_active: boolean }

export type AdminOverview = {
  total_users: number
  active_users: number
  new_users_this_month: number
  total_trips: number
  total_distance_km: number
  co2_saved_kg: number
  co2_emitted_kg: number
  credits_issued: number
  credits_redeemed: number
  credits_adjusted: number
  vouchers_redeemed: number
  monthly: { label: string; co2_saved_kg: number; credits_issued: number; trips: number }[]
  voucher_categories: { category: string; count: number }[]
  modes: { mode: string; trips: number }[]
}

/** Everything the console reads and changes. Implemented by the live backend and by the in-memory demo. */
export interface Backend {
  readonly live: boolean
  overview(): Promise<AdminOverview>
  users(): Promise<AdminUser[]>
  createUser(input: AdminUserCreate): Promise<AdminUser>
  updateUser(id: number, input: AdminUserUpdate): Promise<AdminUser>
  deleteUser(id: number): Promise<void>
  adjustCredits(id: number, amount: number, reason: string): Promise<AdminUser>
  wallet(id: number): Promise<AdminWallet>
  setPassword(id: number, password: string): Promise<void>
  trips(): Promise<AdminTrip[]>
  factors(): Promise<EmissionFactor[]>
  saveFactor(mode: string, factor: number): Promise<EmissionFactor>
  deleteFactor(mode: string): Promise<void>
  vouchers(): Promise<AdminVoucher[]>
  createVoucher(input: VoucherInput): Promise<AdminVoucher>
  updateVoucher(id: number, input: VoucherUpdate): Promise<AdminVoucher>
  expireVoucher(id: number): Promise<AdminVoucher>
  archiveVoucher(id: number): Promise<void>
  redemptions(): Promise<Redemption[]>
  merchants(): Promise<Merchant[]>
  createMerchant(input: MerchantInput): Promise<Merchant>
  updateMerchant(id: number, input: Partial<MerchantInput>): Promise<Merchant>
  deleteMerchant(id: number): Promise<void>
  /** Finds an issued voucher code; case and spaces are ignored. Rejects with status 404 if unknown. */
  lookupCode(code: string): Promise<Redemption>
  /** Marks a code as used at the shop. Rejects with status 409 if it was used already. */
  useCode(code: string): Promise<Redemption>
  undoUseCode(code: string): Promise<Redemption>
}

// ---------- endpoints ----------

export async function checkHealth(): Promise<{ ok: boolean; latencyMs: number }> {
  const started = performance.now()
  const body = await request<{ status: string }>('GET', '/health')
  return { ok: body.status === 'ok', latencyMs: Math.round(performance.now() - started) }
}

export const auth = {
  login: (email: string, password: string) => request<LoginResponse>('POST', '/auth/login', undefined, { email, password }),
  // Exchanges a Firebase ID token (Google sign-in) for a backend access token.
  firebase: (idToken: string) => request<LoginResponse>('POST', '/auth/firebase', undefined, { id_token: idToken }),
  me: (token: string) => request<SessionUser>('GET', '/auth/me', token),
  logout: (token: string) => request<void>('POST', '/auth/logout', token),
}

const LIST_LIMIT = 2000

/** The real backend. onAuthError runs when the token was rejected (expired, revoked or no longer an admin). */
export function liveBackend(token: string, onAuthError: () => void): Backend {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    try {
      return await request<T>(method, path, token, body)
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) onAuthError()
      throw error
    }
  }
  const factor = (mode: string) => `/admin/emission-factors/${encodeURIComponent(mode)}`
  const code = (value: string) => `/admin/redemption-codes/${encodeURIComponent(value.replace(/\s+/g, ''))}`

  return {
    live: true,
    overview: () => call('GET', '/admin/overview'),
    users: () => call('GET', '/admin/users'),
    createUser: (input) => call('POST', '/admin/users', input),
    updateUser: (id, input) => call('PATCH', `/admin/users/${id}`, input),
    deleteUser: (id) => call('DELETE', `/admin/users/${id}`),
    adjustCredits: (id, amount, reason) => call('POST', `/admin/users/${id}/credits`, { amount, reason }),
    wallet: (id) => call('GET', `/admin/users/${id}/wallet`),
    setPassword: (id, password) => call('POST', `/admin/users/${id}/password`, { password }),
    trips: () => call('GET', `/admin/trips?limit=${LIST_LIMIT}`),
    factors: () => call('GET', '/admin/emission-factors'),
    saveFactor: (mode, value) => call('PUT', factor(mode), { factor: value }),
    deleteFactor: (mode) => call('DELETE', factor(mode)),
    vouchers: () => call('GET', '/admin/vouchers?include_archived=true'),
    createVoucher: (input) => call('POST', '/admin/vouchers', input),
    updateVoucher: (id, input) => call('PATCH', `/admin/vouchers/${id}`, input),
    expireVoucher: (id) => call('POST', `/admin/vouchers/${id}/expire`),
    archiveVoucher: (id) => call('DELETE', `/admin/vouchers/${id}`),
    redemptions: () => call('GET', `/admin/redemptions?limit=${LIST_LIMIT}`),
    merchants: () => call('GET', '/admin/merchants'),
    createMerchant: (input) => call('POST', '/admin/merchants', input),
    updateMerchant: (id, input) => call('PATCH', `/admin/merchants/${id}`, input),
    deleteMerchant: (id) => call('DELETE', `/admin/merchants/${id}`),
    lookupCode: (value) => call('GET', code(value)),
    useCode: (value) => call('POST', `${code(value)}/use`),
    undoUseCode: (value) => call('DELETE', `${code(value)}/use`),
  }
}
