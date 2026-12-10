import { useState } from 'react'
import { Eye, EyeOff, Minus, Plus } from 'lucide-react'
import type { AdminUser, AdminUserCreate, AdminVoucher, EmissionFactor, Merchant, MerchantInput, Role, VoucherInput } from './api'
import { formatNumber, toLocalInput } from './format'
import { FormDialog } from './ui'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Same rule as carbon_backend (app/schemas/admin.py MERCHANT_CODE_PATTERN).
const MERCHANT_CODE = /^[A-Z0-9][A-Z0-9_-]{1,19}$/
const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()

function PasswordInput({ name, placeholder, autoFocus }: { name: string; placeholder: string; autoFocus?: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <span className="password-input">
      <input name={name} type={visible ? 'text' : 'password'} autoComplete="new-password" placeholder={placeholder} autoFocus={autoFocus} />
      <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible((v) => !v)}>
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  )
}

function checkPassword(password: string, confirm: string) {
  if (password.length < 8) throw new Error('The password must be at least 8 characters.')
  if (password.length > 128) throw new Error('The password must be at most 128 characters.')
  if (password !== confirm) throw new Error('The two passwords do not match.')
}

export function UserDialog({
  user,
  users,
  isSelf,
  close,
  save,
}: {
  user?: AdminUser
  users: AdminUser[]
  isSelf: boolean
  close: () => void
  save: (input: AdminUserCreate) => Promise<void>
}) {
  return (
    <FormDialog
      eyebrow={user ? 'Edit account' : 'New account'}
      title={user ? `Edit ${user.full_name}` : 'Add user'}
      submitLabel={user ? 'Save changes' : 'Create account'}
      close={close}
      onSubmit={async (form) => {
        const full_name = text(form, 'name')
        const email = text(form, 'email').toLowerCase()
        const role = text(form, 'role') as Role
        const is_active = text(form, 'status') === 'active'
        const password = String(form.get('password') ?? '')
        if (!full_name) throw new Error('Please enter a full name.')
        if (full_name.length > 100) throw new Error('The full name must be at most 100 characters.')
        if (!EMAIL.test(email)) throw new Error('Please enter a valid email address.')
        if (users.some((other) => other.email.toLowerCase() === email && other.id !== user?.id))
          throw new Error('Another account already uses this email address.')
        if (!user && password) checkPassword(password, String(form.get('confirm') ?? ''))
        await save({ full_name, email, role, is_active, ...(!user && password ? { password } : {}) })
      }}
    >
      <label>
        <span>Full name</span>
        <input name="name" defaultValue={user?.full_name ?? ''} placeholder="Enter full name" maxLength={100} autoFocus />
      </label>
      <label>
        <span>Email address</span>
        <input name="email" type="email" defaultValue={user?.email ?? ''} placeholder="name@example.com" />
      </label>
      <div className="form-row">
        <label>
          <span>Role</span>
          <select name="role" defaultValue={user?.role ?? 'user'} disabled={isSelf}>
            <option value="user">User (mobile app)</option>
            <option value="admin">Administrator (this console)</option>
            <option value="merchant">Merchant</option>
          </select>
          {isSelf && <input type="hidden" name="role" value="admin" />}
        </label>
        <label>
          <span>Account status</span>
          <select name="status" defaultValue={user && !user.is_active ? 'inactive' : 'active'} disabled={isSelf}>
            <option value="active">Active</option>
            <option value="inactive">Disabled</option>
          </select>
          {isSelf && <input type="hidden" name="status" value="active" />}
        </label>
      </div>
      {isSelf && <small className="field-hint">You cannot change your own role or disable your own account.</small>}
      {!user && (
        <>
          <div className="form-row">
            <label>
              <span>Password (optional)</span>
              <PasswordInput name="password" placeholder="At least 8 characters" />
            </label>
            <label>
              <span>Confirm password</span>
              <PasswordInput name="confirm" placeholder="Repeat the password" />
            </label>
          </div>
          <small className="field-hint">
            Without a password the account signs in with Google only. Administrators need one to use email sign-in.
          </small>
        </>
      )}
    </FormDialog>
  )
}

export function CreditDialog({
  user,
  close,
  save,
}: {
  user: AdminUser
  close: () => void
  save: (amount: number, reason: string) => Promise<void>
}) {
  const [direction, setDirection] = useState<'add' | 'remove'>('add')
  const [amount, setAmount] = useState('')
  const value = Number(amount)
  const delta = Number.isInteger(value) && value > 0 ? (direction === 'add' ? value : -value) : 0
  return (
    <FormDialog
      eyebrow="Credits"
      title={`Adjust credits for ${user.full_name}`}
      submitLabel={direction === 'add' ? 'Add credits' : 'Remove credits'}
      close={close}
      onSubmit={async (form) => {
        const reason = text(form, 'reason')
        if (!Number.isInteger(value) || value <= 0) throw new Error('Enter a whole number of credits greater than 0.')
        if (value > 100_000) throw new Error('At most 100,000 credits per adjustment.')
        if (user.credits_balance + delta < 0)
          throw new Error(`The balance cannot go below zero (current balance ${formatNumber(user.credits_balance)}).`)
        if (!reason) throw new Error('Please give a reason; it is shown in the credit history.')
        await save(delta, reason)
      }}
    >
      <div className="direction-toggle" role="group" aria-label="Add or remove credits">
        <button type="button" className={direction === 'add' ? 'active add' : ''} onClick={() => setDirection('add')}>
          <Plus size={15} /> Add
        </button>
        <button type="button" className={direction === 'remove' ? 'active remove' : ''} onClick={() => setDirection('remove')}>
          <Minus size={15} /> Remove
        </button>
      </div>
      <label>
        <span>Credits</span>
        <input
          name="amount"
          type="number"
          min="1"
          max="100000"
          step="1"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="e.g. 100"
          autoFocus
        />
      </label>
      <label>
        <span>Reason</span>
        <input name="reason" maxLength={200} placeholder="e.g. Compensation for a lost trip" />
      </label>
      <div className="balance-preview">
        <span>
          Current balance <b>{formatNumber(user.credits_balance)}</b>
        </span>
        <span>
          After <b className={user.credits_balance + delta < 0 ? 'negative' : ''}>{formatNumber(user.credits_balance + delta)}</b>
        </span>
      </div>
      <small className="field-hint">Manual adjustments are recorded with your email and are not counted as credits earned.</small>
    </FormDialog>
  )
}

export function PasswordDialog({
  user,
  isSelf,
  close,
  save,
}: {
  user: { full_name: string; email: string }
  isSelf: boolean
  close: () => void
  save: (password: string) => Promise<void>
}) {
  return (
    <FormDialog
      eyebrow="Security"
      title={isSelf ? 'Change my password' : `Set password for ${user.full_name}`}
      submitLabel="Set password"
      close={close}
      onSubmit={async (form) => {
        const password = String(form.get('password') ?? '')
        checkPassword(password, String(form.get('confirm') ?? ''))
        await save(password)
      }}
    >
      <label>
        <span>New password</span>
        <PasswordInput name="password" placeholder="At least 8 characters" autoFocus />
      </label>
      <label>
        <span>Confirm new password</span>
        <PasswordInput name="confirm" placeholder="Repeat the password" />
      </label>
      <small className="field-hint">
        {isSelf
          ? 'Your other sessions are signed out; this one stays signed in.'
          : `${user.email} can then sign in with this password and is signed out of every device now.`}
      </small>
    </FormDialog>
  )
}

const CATEGORIES = ['transport', 'shopping', 'green', 'charity', 'food']

export function VoucherDialog({
  voucher,
  categories,
  merchants,
  close,
  save,
}: {
  voucher?: AdminVoucher
  categories: string[]
  merchants: Merchant[]
  close: () => void
  /** newMerchant is set when the admin typed a code that does not exist yet: create it first. */
  save: (input: VoucherInput, newMerchant?: MerchantInput) => Promise<void>
}) {
  const options = [...new Set([...CATEGORIES, ...categories])].sort()
  const [merchantCode, setMerchantCode] = useState(voucher?.merchant_code ?? '')
  const typed = merchantCode.trim().toUpperCase()
  const match = typed ? merchants.find((merchant) => merchant.code === typed) : undefined
  // Keeping a voucher's current merchant is fine even if it was deactivated since.
  const usable = match && (match.is_active || match.id === voucher?.merchant_id)
  // A code nobody has yet: the form asks for the new merchant's details and creates it with the voucher.
  const creating = Boolean(typed) && !match && MERCHANT_CODE.test(typed)
  return (
    <FormDialog
      wide
      eyebrow={voucher ? 'Edit voucher' : 'New voucher'}
      title={voucher ? `Edit ${voucher.title}` : 'Add voucher'}
      submitLabel={voucher ? 'Save changes' : 'Create voucher'}
      close={close}
      onSubmit={async (form) => {
        const title = text(form, 'title')
        const credits = Number(text(form, 'credits'))
        const rating = Number(text(form, 'rating'))
        const expires = text(form, 'expires_at')
        const availability = text(form, 'availability') || 'Always available'
        if (!title) throw new Error('Please enter a title.')
        if (!Number.isInteger(credits) || credits < 1 || credits > 100_000)
          throw new Error('Credits must be a whole number from 1 to 100,000.')
        if (!Number.isFinite(rating) || rating < 0 || rating > 5) throw new Error('Rating must be between 0 and 5.')
        if (expires && !voucher && new Date(expires) <= new Date()) throw new Error('The expiry date must be in the future.')
        if (typed && !match && !creating)
          throw new Error("The merchant code must be 2-20 letters, digits, '-' or '_', starting with a letter or digit.")
        if (match && !usable) throw new Error(`Merchant ${match.code} is deactivated. Activate it in Merchants first or choose another.`)
        const newMerchant: MerchantInput | undefined = creating
          ? {
              code: typed,
              name: text(form, 'merchant_name'),
              contact: text(form, 'merchant_contact'),
              address: text(form, 'merchant_address'),
              is_active: true,
            }
          : undefined
        if (newMerchant && !newMerchant.name) throw new Error(`Please enter the name of the new merchant ${typed}.`)
        await save({
          title,
          description: text(form, 'description'),
          credits,
          category: text(form, 'category').toLowerCase() || null,
          rating,
          availability,
          expires_at: expires || null,
          merchant_code: typed || null,
        }, newMerchant)
      }}
    >
      <label>
        <span>Merchant code (optional)</span>
        <input
          name="merchant_code"
          list="voucher-merchants"
          value={merchantCode}
          onChange={(event) => setMerchantCode(event.target.value.toUpperCase())}
          maxLength={20}
          placeholder="e.g. CF001 — leave empty for a Carbon Tracker reward"
          autoComplete="off"
          autoFocus
        />
        <datalist id="voucher-merchants">
          {merchants
            .filter((merchant) => merchant.is_active)
            .map((merchant) => (
              <option key={merchant.id} value={merchant.code}>
                {merchant.name}
              </option>
            ))}
        </datalist>
        <small className={`merchant-match ${typed && !usable && !creating ? 'bad' : ''}`}>
          {!typed
            ? 'Pick an existing merchant or type a new code to add one. Empty = Carbon Tracker reward (codes start with CT-).'
            : !match
              ? creating
                ? `New merchant ${typed} — fill in its details below; it is created with this voucher.`
                : "Use 2-20 letters, digits, '-' or '_'."
              : !usable
                ? `${match.name} is deactivated.`
                : `${match.name}${match.address ? ` · ${match.address}` : ''} — codes start with ${match.code}-`}
        </small>
      </label>
      {creating && (
        <fieldset className="new-merchant">
          <legend>New merchant {typed}</legend>
          <label>
            <span>Merchant name</span>
            <input name="merchant_name" maxLength={100} placeholder="e.g. Green Bean Coffee" />
          </label>
          <div className="form-row">
            <label>
              <span>Contact (optional)</span>
              <input name="merchant_contact" maxLength={200} placeholder="Person, phone or email" />
            </label>
            <label>
              <span>Address (optional)</span>
              <input name="merchant_address" maxLength={300} placeholder="Where users redeem it" />
            </label>
          </div>
        </fieldset>
      )}
      <label>
        <span>Title</span>
        <input name="title" defaultValue={voucher?.title ?? ''} maxLength={100} placeholder="e.g. Free Bus Ticket" />
      </label>
      <label>
        <span>Description</span>
        <textarea name="description" defaultValue={voucher?.description ?? ''} maxLength={500} rows={3} placeholder="What the user gets" />
      </label>
      <div className="form-row three">
        <label>
          <span>Price (credits)</span>
          <input name="credits" type="number" min="1" max="100000" step="1" defaultValue={voucher?.credits ?? ''} placeholder="300" />
        </label>
        <label>
          <span>Category</span>
          <input name="category" list="voucher-categories" defaultValue={voucher?.category ?? ''} maxLength={50} placeholder="transport" />
          <datalist id="voucher-categories">
            {options.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </label>
        <label>
          <span>Rating</span>
          <input name="rating" type="number" min="0" max="5" step="0.1" defaultValue={voucher?.rating ?? 5} />
        </label>
      </div>
      <div className="form-row">
        <label>
          <span>Expires (optional)</span>
          <input name="expires_at" type="datetime-local" defaultValue={toLocalInput(voucher?.expires_at ?? null)} />
        </label>
        <label>
          <span>Availability text</span>
          <input name="availability" defaultValue={voucher?.availability ?? 'Always available'} maxLength={100} />
        </label>
      </div>
      <small className="field-hint">
        With an expiry date the apps show the days left and the voucher expires automatically. Leave it empty to show the
        availability text. A price change only affects future redemptions.
      </small>
    </FormDialog>
  )
}

export function MerchantDialog({
  merchant,
  merchants,
  close,
  save,
}: {
  merchant?: Merchant
  merchants: Merchant[]
  close: () => void
  save: (input: MerchantInput) => Promise<void>
}) {
  return (
    <FormDialog
      eyebrow={merchant ? 'Edit merchant' : 'New merchant'}
      title={merchant ? `Edit ${merchant.name}` : 'Add merchant'}
      submitLabel={merchant ? 'Save changes' : 'Create merchant'}
      close={close}
      onSubmit={async (form) => {
        const code = text(form, 'code').toUpperCase()
        const name = text(form, 'name')
        if (!MERCHANT_CODE.test(code))
          throw new Error("The merchant code must be 2-20 letters, digits, '-' or '_', starting with a letter or digit.")
        if (merchants.some((other) => other.code === code && other.id !== merchant?.id))
          throw new Error(`Another merchant already uses the code ${code}.`)
        if (!name) throw new Error('Please enter the merchant name.')
        await save({
          code,
          name,
          contact: text(form, 'contact'),
          address: text(form, 'address'),
          is_active: text(form, 'status') === 'active',
        })
      }}
    >
      <div className="form-row">
        <label>
          <span>Merchant code</span>
          <input
            name="code"
            defaultValue={merchant?.code ?? ''}
            maxLength={20}
            placeholder="e.g. CF001"
            autoComplete="off"
            className="mono-input"
            autoFocus
            onInput={(event) => {
              event.currentTarget.value = event.currentTarget.value.toUpperCase()
            }}
          />
        </label>
        <label>
          <span>Status</span>
          <select name="status" defaultValue={merchant && !merchant.is_active ? 'inactive' : 'active'}>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </select>
        </label>
      </div>
      <label>
        <span>Merchant name</span>
        <input name="name" defaultValue={merchant?.name ?? ''} maxLength={100} placeholder="e.g. Green Bean Coffee" />
      </label>
      <label>
        <span>Contact (optional)</span>
        <input name="contact" defaultValue={merchant?.contact ?? ''} maxLength={200} placeholder="Person, phone or email" />
      </label>
      <label>
        <span>Address (optional)</span>
        <input name="address" defaultValue={merchant?.address ?? ''} maxLength={300} placeholder="Where users redeem the voucher" />
      </label>
      <small className="field-hint">
        {merchant
          ? 'Changing the code only affects new codes; codes already given to users keep working.'
          : 'The code is what you enter when creating this merchant’s vouchers. Users’ voucher codes start with it.'}
      </small>
    </FormDialog>
  )
}

export function FactorDialog({
  factor,
  factors,
  close,
  save,
}: {
  factor?: EmissionFactor
  factors: EmissionFactor[]
  close: () => void
  save: (mode: string, value: number) => Promise<void>
}) {
  return (
    <FormDialog
      eyebrow={factor ? 'Edit factor' : 'New factor'}
      title={factor ? `Edit ${factor.mode}` : 'Add emission factor'}
      submitLabel={factor ? 'Save changes' : 'Add factor'}
      close={close}
      onSubmit={async (form) => {
        const mode = factor?.mode ?? text(form, 'mode')
        const raw = text(form, 'factor')
        const value = Number(raw)
        if (!mode) throw new Error('Please enter a transport mode.')
        if (mode.length > 50) throw new Error('The transport mode must be at most 50 characters.')
        if (!factor && factors.some((other) => other.mode.toLowerCase() === mode.toLowerCase()))
          throw new Error('This transport mode already has a factor; edit that row instead.')
        if (raw === '' || !Number.isFinite(value) || value < 0 || value > 10)
          throw new Error('The emission factor must be a number between 0 and 10.')
        await save(mode, value)
      }}
    >
      <label>
        <span>Transport mode</span>
        <input name="mode" defaultValue={factor?.mode ?? ''} placeholder="e.g. Metro" disabled={Boolean(factor)} autoFocus={!factor} />
      </label>
      <div className="form-row">
        <label>
          <span>Emission factor</span>
          <input
            name="factor"
            type="number"
            min="0"
            max="10"
            step="any"
            defaultValue={factor?.factor ?? ''}
            placeholder="0.05"
            autoFocus={Boolean(factor)}
          />
        </label>
        <label>
          <span>Unit</span>
          <input value="kg CO₂/km" disabled readOnly />
        </label>
      </div>
      <small className="field-hint">Used for new trips. CO₂ saved is measured against a 0.5 kg CO₂/km baseline; 1 kg saved earns 1 credit.</small>
    </FormDialog>
  )
}
