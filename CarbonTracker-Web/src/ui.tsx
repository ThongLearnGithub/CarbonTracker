import { useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react'
import { messageOf } from './api'
import { formatNumber, initialsOf, toneOf, type Sort } from './format'
import { PAGE_SIZES, useEscape } from './hooks'

export type Source = 'loading' | 'live' | 'demo' | 'error'

export function Button({
  children,
  variant = 'primary',
  type = 'button',
  disabled,
  title,
  onClick,
}: {
  children: ReactNode
  variant?: 'primary' | 'quiet' | 'danger' | 'ghost'
  type?: 'button' | 'submit'
  disabled?: boolean
  title?: string
  onClick?: () => void
}) {
  return (
    <button type={type} className={`button ${variant}`} disabled={disabled} title={title} onClick={onClick}>
      {children}
    </button>
  )
}

export function SourceChip({ source }: { source: Source }) {
  const label = { loading: 'Loading…', live: 'Live', demo: 'Demo', error: 'Error' }[source]
  const title = {
    loading: 'Loading from carbon_backend',
    live: 'Live data from carbon_backend',
    demo: 'Demo data: nothing is sent to the backend',
    error: 'This data could not be loaded',
  }[source]
  return (
    <span className={`source-chip ${source}`} title={title}>
      {label}
    </span>
  )
}

export function Avatar({ id, name, size }: { id: number; name: string; size?: 'large' }) {
  return <span className={`avatar ${toneOf(id)} ${size ?? ''}`}>{initialsOf(name)}</span>
}

/** A user's name that opens their detail panel. */
export function UserLink({ id, name, email, onOpen }: { id: number; name: string; email?: string; onOpen: (id: number) => void }) {
  return (
    <button
      type="button"
      className="user-name link-button"
      title={`Open ${name}`}
      onClick={(event) => {
        event.stopPropagation()
        onOpen(id)
      }}
    >
      <Avatar id={id} name={name} />
      <span>
        <strong>{name}</strong>
        {email && <small>{email}</small>}
      </span>
    </button>
  )
}

export function TextLink({ children, title, onClick }: { children: ReactNode; title?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="text-link"
      title={title}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {children}
    </button>
  )
}

export function PanelHeading({
  eyebrow,
  title,
  description,
  source,
  actions,
}: {
  eyebrow: string
  title: string
  description: string
  source: Source
  actions?: ReactNode
}) {
  return (
    <div className="panel-heading">
      <div>
        <span className="eyebrow">
          {eyebrow} <SourceChip source={source} />
        </span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {actions && <div className="panel-actions">{actions}</div>}
    </div>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <label className="search-field">
      <Search size={18} />
      <input data-search value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      {value ? (
        <button type="button" className="clear-search" aria-label="Clear search" onClick={() => onChange('')}>
          <X size={14} />
        </button>
      ) : (
        <kbd title="Press Ctrl+K (⌘K on Mac) to search">Ctrl K</kbd>
      )}
    </label>
  )
}

/** Clickable filter chips, e.g. All / Active / Inactive with counts. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string; count?: number }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented" role="group">
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={option.value === value ? 'active' : ''}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <em>{formatNumber(option.count)}</em>}
        </button>
      ))}
    </div>
  )
}

export function SelectField({
  value,
  onChange,
  children,
  label,
}: {
  value: string
  onChange: (value: string) => void
  children: ReactNode
  label: string
}) {
  return (
    <label className="select-field" title={label}>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  )
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="quiet" title="Download the filtered rows as CSV" onClick={onClick}>
      <Download size={16} /> Export
    </Button>
  )
}

export function SortHeader<K extends string>({
  label,
  column,
  sort,
  onSort,
  align,
}: {
  label: string
  column: K
  sort: Sort<K>
  onSort: (column: K) => void
  align?: 'right'
}) {
  const active = sort.key === column
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <th className={align === 'right' ? 'align-right' : ''} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`sort-button ${active ? 'active' : ''}`} onClick={() => onSort(column)}>
        {label} <Icon size={12} />
      </button>
    </th>
  )
}

function pageWindow(page: number, pageCount: number) {
  const size = Math.min(5, pageCount)
  const first = Math.min(Math.max(1, page - 2), pageCount - size + 1)
  return Array.from({ length: size }, (_, index) => first + index)
}

export function Pagination({
  page,
  pageCount,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number
  pageCount: number
  pageSize: number
  total: number
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  return (
    <footer className="table-footer">
      <span className="page-info">
        Showing {from} to {to} of {formatNumber(total)} entries
        <select aria-label="Rows per page" value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} / page
            </option>
          ))}
        </select>
      </span>
      <div>
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={16} />
        </button>
        {pageWindow(page, pageCount).map((number) => (
          <button
            type="button"
            key={number}
            className={number === page ? 'current' : ''}
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onPage(number)}
          >
            {number}
          </button>
        ))}
        <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
    </footer>
  )
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      {icon}
      <strong>{title}</strong>
      <span>{text}</span>
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon={<CircleAlert size={27} />}
      title="Could not load this data"
      text={message}
      action={
        <Button variant="quiet" onClick={onRetry}>
          <RefreshCw size={15} /> Try again
        </Button>
      }
    />
  )
}

export function LoadingRows() {
  return (
    <div className="loading-rows" aria-busy="true">
      {Array.from({ length: 5 }, (_, index) => (
        <i key={index} />
      ))}
    </div>
  )
}

// ---------- overlays ----------

export function Dialog({
  close,
  className,
  children,
}: {
  close: () => void
  className?: string
  children: ReactNode
}) {
  useEscape(close)
  return (
    <div className="overlay" onMouseDown={close}>
      <div className={`dialog ${className ?? ''}`} role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

export function FormDialog({
  eyebrow,
  title,
  submitLabel,
  close,
  onSubmit,
  children,
  wide,
}: {
  eyebrow: string
  title: string
  submitLabel: string
  close: () => void
  /** Resolve to finish; throw to show the message in the dialog. */
  onSubmit: (form: FormData) => Promise<void>
  children: ReactNode
  wide?: boolean
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEscape(close)
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    onSubmit(new FormData(event.currentTarget)).catch((reason: unknown) => {
      setError(messageOf(reason))
      setBusy(false)
    })
  }
  return (
    <div className="overlay" onMouseDown={close}>
      <form
        className={`dialog form-dialog ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
        noValidate
      >
        <header>
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h3>{title}</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {error && (
          <p className="dialog-notice" role="alert">
            {error}
          </p>
        )}
        {children}
        <div className="dialog-actions">
          <Button variant="quiet" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </form>
    </div>
  )
}

export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  busyLabel = 'Working…',
  tone = 'danger',
  icon,
  close,
  confirm,
}: {
  title: string
  text: string
  confirmLabel: string
  busyLabel?: string
  tone?: 'danger' | 'primary'
  icon?: ReactNode
  close: () => void
  confirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Dialog close={close} className="delete-dialog">
      <span className={tone === 'danger' ? 'danger-icon' : 'confirm-icon'}>{icon ?? <TriangleAlert size={22} />}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      {error && (
        <p className="dialog-notice" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <Button variant="quiet" onClick={close}>
          Cancel
        </Button>
        <Button
          variant={tone}
          disabled={busy}
          onClick={() => {
            setBusy(true)
            setError('')
            confirm().catch((reason: unknown) => {
              setError(messageOf(reason))
              setBusy(false)
            })
          }}
        >
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}

export function Drawer({
  eyebrow,
  title,
  subtitle,
  close,
  children,
}: {
  eyebrow: string
  title: ReactNode
  subtitle?: ReactNode
  close: () => void
  children: ReactNode
}) {
  useEscape(close)
  return (
    <div className="drawer-overlay" onMouseDown={close}>
      <aside className="drawer" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Close panel" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  )
}

export function Stat({ label, value, tone, onClick }: { label: string; value: ReactNode; tone?: 'green' | 'red'; onClick?: () => void }) {
  const content = (
    <>
      <span>{label}</span>
      <b className={tone ?? ''}>{value}</b>
    </>
  )
  return onClick ? (
    <button type="button" className="stat clickable" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="stat">{content}</div>
  )
}
