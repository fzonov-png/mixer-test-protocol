export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function parseDecimal(value: string): number | null {
  const normalized = value.trim().replace(/\s+/g, '').replace(',', '.')
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null
  const result = Number(normalized)
  return Number.isFinite(result) ? result : null
}

export function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

export function fmt(value: number, digits = 1): string {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value)
}

export function fmtCompact(value: number, maxDigits = 1): string {
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: maxDigits
  }).format(value)
}

export function fmtInt(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value)
}

export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last > 1 && last < 5) return few
  if (last === 1) return one
  return many
}

export function withUnit(value: string, unit: string): string {
  return unit ? `${value} ${unit}` : value
}

export function toISO(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayISO(): string {
  return toISO(new Date())
}

export function parseISO(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDaysISO(dateStr: string, days: number): string {
  const date = parseISO(dateStr)
  date.setDate(date.getDate() + days)
  return toISO(date)
}

export function formatDateNumeric(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return `${d}.${m}.${y}`
}

export function formatDateCompact(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return `${d}.${m}.${y.slice(2)}`
}

export function formatDateLong(dateStr: string): string {
  const date = parseISO(dateStr)
  const text = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date)
  return text.replace(/\s*г\.$/, '')
}

export function formatWeekday(dateStr: string): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(parseISO(dateStr))
}

export function formatTodayLong(): string {
  const now = new Date()
  const dateText = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
    .format(now)
    .replace(/\s*г\.$/, '')
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(now)
  return `${dateText}, ${weekday}`
}

export function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const datePart = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date)
  const timePart = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
  return `${datePart} ${timePart}`
}

export function nowTime(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

export function formatOperating(hours: number, minutes: number, style: 'ui' | 'excel' | 'compact' = 'ui'): string {
  if (style === 'excel') return `${hours}ч-${minutes}м`
  if (style === 'compact') return `${hours} ч ${String(minutes).padStart(2, '0')} м`
  return `${hours} ч ${String(minutes).padStart(2, '0')} м`
}

export function formatCurrentRange(current: { min: number; max: number }): string {
  const isSingle = Math.abs(current.max - current.min) < 0.001
  if (isSingle) return `${fmtCompact(current.min, 6).replace('.', ',')} А`
  return `${fmtCompact(current.min, 6)}–${fmtCompact(current.max, 6)} А`
}

export function formatCurrentExcel(current: { min: number; max: number }): string | number {
  const isSingle = Math.abs(current.max - current.min) < 0.001
  if (isSingle) return current.min
  return `${fmtCompact(current.min, 6)}-${fmtCompact(current.max, 6)}`
}

export function formatPressure(value: number): string {
  return fmtCompact(value, 2)
}

export function formatPct(value: number, digits = 0): string {
  return `${fmt(value, digits)}%`
}

export function uid(prefix = 'id'): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${random}`
}

export function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 5) return 'Доброй ночи'
  if (hour < 12) return 'Доброе утро'
  if (hour < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function normalizeTimeInput(value: string): string {
  const match = value.trim().match(/^(\d{1,2})[-:.\s](\d{2})$/)
  if (!match) return value.trim()
  const h = Math.min(23, Number(match[1]))
  const m = Math.min(59, Number(match[2]))
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function dateFromProtocol(dateStr: string, timeStr = '00:00'): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  const [hh, mm] = timeStr.split(':').map(Number)
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0)
}

export function fileSafeDate(dateStr: string): string {
  return dateStr.split('-').reverse().join('.')
}


export function protocolStatusLabel(status: 'active' | 'completed'): string {
  return status === 'active' ? 'В работе' : 'Заполнен'
}

/** Local calendar date (YYYY-MM-DD) for an ISO timestamp. */
export function isoToLocalDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** A protocol belongs to today if its test date or creation date is today. */
export function isTodayProtocol(protocol: { date: string; createdAt: string }, today = todayISO()): boolean {
  return protocol.date === today || isoToLocalDate(protocol.createdAt) === today
}
