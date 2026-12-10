import { useEffect, useState, type FormEvent } from 'react'
import { BadgeCheck, CircleAlert, RotateCcw, ScanLine, Search, TicketCheck } from 'lucide-react'
import { ApiError, messageOf, type Backend, type Redemption } from '../api'
import { formatDateTime, formatNumber } from '../format'
import type { Nav } from '../types'
import { Button, TextLink, UserLink } from '../ui'

type Result = { status: 'idle' } | { status: 'busy' } | { status: 'found'; row: Redemption } | { status: 'error'; message: string }

/**
 * The counter workflow: a user shows the code they got when redeeming, the admin (on the merchant's behalf)
 * checks it here and marks it used. A code can only be used once.
 */
export default function CodeCheck({
  backend,
  nav,
  initialCode,
  onChanged,
}: {
  backend: Backend
  nav: Nav
  /** Look this code up straight away (e.g. after clicking a code in the table). */
  initialCode?: string
  /** After marking used / undoing: refresh lists and show a message. */
  onChanged: (message: string) => void
}) {
  const [code, setCode] = useState(initialCode ?? '')
  const [result, setResult] = useState<Result>({ status: 'idle' })
  const [working, setWorking] = useState(false)

  const lookup = async (value: string) => {
    const wanted = value.replace(/\s+/g, '').toUpperCase()
    if (!wanted) {
      setResult({ status: 'error', message: 'Type the code the user shows, e.g. CF001-7KQ2M9.' })
      return
    }
    setResult({ status: 'busy' })
    try {
      setResult({ status: 'found', row: await backend.lookupCode(wanted) })
    } catch (error) {
      setResult({
        status: 'error',
        message: error instanceof ApiError && error.status === 404 ? `${wanted} is not a code we issued. Check for typos.` : messageOf(error),
      })
    }
  }

  useEffect(() => {
    // Looking the code up is the external call; state is only set after it resolves.
    // oxlint-disable-next-line react/set-state-in-effect
    if (initialCode) void lookup(initialCode)
    // Only on mount: the parent remounts this component with a new key for another code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void lookup(code)
  }

  const act = async (row: Redemption, undo: boolean) => {
    setWorking(true)
    try {
      const next = undo ? await backend.undoUseCode(row.code) : await backend.useCode(row.code)
      setResult({ status: 'found', row: next })
      onChanged(undo ? `${row.code} is unused again.` : `${row.code} accepted: ${row.voucher_title} for ${row.user_name}.`)
    } catch (error) {
      // Someone else used it in the meantime: show the fresh state with the message.
      setResult({ status: 'error', message: messageOf(error) })
      if (error instanceof ApiError && error.status === 409) void lookup(row.code)
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="code-check">
      <form className="code-check-form" onSubmit={submit}>
        <span className="code-check-icon">
          <ScanLine size={20} />
        </span>
        <label>
          <span>Check a voucher code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="e.g. CF001-7KQ2M9"
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            aria-label="Voucher code"
          />
        </label>
        <Button type="submit" disabled={result.status === 'busy'}>
          <Search size={16} /> {result.status === 'busy' ? 'Checking…' : 'Check'}
        </Button>
      </form>

      {result.status === 'error' && (
        <p className="code-result bad" role="alert">
          <CircleAlert size={18} /> {result.message}
        </p>
      )}

      {result.status === 'found' && (
        <div className={`code-result ${result.row.used_at ? 'used' : 'valid'}`} role="status">
          <div className="code-result-head">
            {result.row.used_at ? <TicketCheck size={22} /> : <BadgeCheck size={22} />}
            <div>
              <strong className="merchant-code big">{result.row.code}</strong>
              <span>
                {result.row.used_at
                  ? `Already used on ${formatDateTime(result.row.used_at)}${result.row.used_by_email ? ` · by ${result.row.used_by_email}` : ''}`
                  : 'Valid · not used yet'}
              </span>
            </div>
            <div className="code-result-actions">
              {result.row.used_at ? (
                <Button variant="quiet" disabled={working} onClick={() => void act(result.row, true)}>
                  <RotateCcw size={15} /> Undo use
                </Button>
              ) : (
                <Button disabled={working} onClick={() => void act(result.row, false)}>
                  <TicketCheck size={16} /> {working ? 'Saving…' : 'Mark as used'}
                </Button>
              )}
            </div>
          </div>
          <dl className="code-result-grid">
            <div>
              <dt>Voucher</dt>
              <dd>
                <TextLink title="Open voucher" onClick={() => nav.openVoucher(result.row.voucher_id)}>
                  {result.row.voucher_title}
                </TextLink>
              </dd>
            </div>
            <div>
              <dt>Merchant</dt>
              <dd>{result.row.merchant_code ? `${result.row.merchant_code} · ${result.row.merchant_name}` : 'Carbon Tracker (no merchant)'}</dd>
            </div>
            <div>
              <dt>User</dt>
              <dd>
                <UserLink id={result.row.user_id} name={result.row.user_name} email={result.row.user_email} onOpen={nav.openUser} />
              </dd>
            </div>
            <div>
              <dt>Redeemed</dt>
              <dd>
                {formatDateTime(result.row.redeemed_at)} · {formatNumber(result.row.credits)} credits
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  )
}
