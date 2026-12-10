import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Sort, SortDir } from './format'

export const PAGE_SIZES = [10, 25, 50] as const

/** Client-side paging. The page is clamped when the row count shrinks (search, filters, deletes). */
export function usePaged<T>(rows: T[], initialSize = 10) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(initialSize)
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pageCount)
  return {
    rows: rows.slice((current - 1) * pageSize, current * pageSize),
    pager: {
      page: current,
      pageCount,
      pageSize,
      total: rows.length,
      onPage: setPage,
      onPageSize: (size: number) => {
        setPageSize(size)
        setPage(1)
      },
    },
    reset: () => setPage(1),
  }
}

export function useSort<K extends string>(key: K, dir: SortDir = 'asc') {
  const [sort, setSort] = useState<Sort<K>>({ key, dir })
  const toggle = (next: K) =>
    setSort((current) => (current.key === next ? { key: next, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key: next, dir: 'asc' }))
  return { sort, toggle }
}

/** Closes a popover on an outside click or Escape. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void): RefObject<T | null> {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}

// Open dialogs and drawers, newest last: Escape closes only the top one (a dialog opened over a drawer).
const escapeStack: RefObject<() => void>[] = []
if (typeof document !== 'undefined')
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && escapeStack.length > 0) escapeStack[escapeStack.length - 1].current()
  })

/** Runs onEscape while mounted, if this is the topmost dialog or drawer. */
export function useEscape(onEscape: () => void) {
  const latest = useRef(onEscape)
  useEffect(() => {
    latest.current = onEscape
  })
  useEffect(() => {
    escapeStack.push(latest)
    return () => {
      escapeStack.splice(escapeStack.indexOf(latest), 1)
    }
  }, [])
}
