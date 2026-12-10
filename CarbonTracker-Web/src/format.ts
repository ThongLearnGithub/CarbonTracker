// Formatting and small helpers shared by the console views.
import type { Role } from './api'

export const formatNumber = (value: number, digits = 0) =>
  value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

export const compact = (value: number) =>
  Math.abs(value) >= 1000 ? `${formatNumber(value / 1000, Math.abs(value) >= 10_000 ? 0 : 1)}k` : formatNumber(value, 1)

export const signed = (value: number) => (value > 0 ? `+${formatNumber(value)}` : formatNumber(value))

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?'

export type AvatarTone = 'mint' | 'blue' | 'amber' | 'violet' | 'coral'
const tones: AvatarTone[] = ['mint', 'blue', 'amber', 'violet', 'coral']
export const toneOf = (id: number) => tones[Math.abs(id) % tones.length]

export const roleLabels: Record<Role, string> = { user: 'User', admin: 'Administrator', merchant: 'Merchant' }

const parse = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value)

export const formatDate = (value: string | null | undefined) =>
  value ? parse(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const formatDateTime = (value: string | null | undefined) =>
  value
    ? parse(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—'

/** Value for <input type="datetime-local"> from a backend timestamp (local time, no zone). */
export const toLocalInput = (value: string | null) => {
  if (!value) return ''
  const date = parse(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export const capitalize = (value: string) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value)

export const categoryColors: Record<string, string> = {
  transport: '#4caf50',
  shopping: '#30a0fb',
  green: '#8bcf8e',
  charity: '#d9b85e',
  food: '#e58b7a',
}
const fallbackColors = ['#a98bd6', '#e58b7a', '#5fb7b0', '#c9a0dc', '#8aa1b4']
export const colorOfCategory = (category: string | null, index = 0) =>
  categoryColors[(category ?? '').toLowerCase()] ?? fallbackColors[index % fallbackColors.length]

export function niceMax(values: number[]) {
  const max = Math.max(...values, 1)
  const magnitude = 10 ** Math.floor(Math.log10(max))
  const step = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((candidate) => candidate * magnitude >= max) ?? 10
  return step * magnitude
}

/** Downloads rows as a CSV file (opens in Excel). */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null)[][]) {
  const cell = (value: string | number | null) => {
    const text = value === null ? '' : String(value)
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const csv = [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export type SortDir = 'asc' | 'desc'
export type Sort<K extends string> = { key: K; dir: SortDir }

export function sortRows<T, K extends string>(rows: T[], sort: Sort<K>, value: (row: T, key: K) => string | number) {
  const factor = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = value(a, sort.key)
    const right = value(b, sort.key)
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor
    return String(left).localeCompare(String(right), 'en', { sensitivity: 'base', numeric: true }) * factor
  })
}
