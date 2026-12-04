import { DomainError } from './errors'

/**
 * Fecha de calendario sin hora ni zona horaria. Usar esto en vez de `Date`
 * evita los clásicos errores de "un día menos" por la diferencia horaria.
 * `month` va de 1 a 12.
 */
export interface CalendarDate {
  readonly year: number
  readonly month: number
  readonly day: number
}

/** Año y mes, con `month` de 1 a 12. */
export interface YearMonth {
  readonly year: number
  readonly month: number
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function daysInMonth(year: number, month: number): number {
  // El día 0 del mes siguiente es el último día del mes pedido.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function isValidCalendarDate(date: CalendarDate): boolean {
  const { year, month, day } = date
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 1900 &&
    year <= 9999 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  )
}

export function parseIsoDate(value: string): CalendarDate {
  const match = ISO_DATE.exec(value)
  if (!match) throw new DomainError(`Fecha inválida: "${value}". Formato esperado AAAA-MM-DD.`)
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  if (!isValidCalendarDate(date)) throw new DomainError(`Fecha inexistente: "${value}".`)
  return date
}

export function isIsoDate(value: string): boolean {
  try {
    parseIsoDate(value)
    return true
  } catch {
    return false
  }
}

export function toIsoDate(date: CalendarDate): string {
  return `${String(date.year).padStart(4, '0')}-${pad2(date.month)}-${pad2(date.day)}`
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day
}

export function addMonths(base: YearMonth, months: number): YearMonth {
  const zeroBased = base.year * 12 + (base.month - 1) + months
  return { year: Math.floor(zeroBased / 12), month: (zeroBased % 12) + 1 }
}

/**
 * Fecha de vencimiento de un mes. Si el día de pago no existe en ese mes
 * (por ejemplo, el 31 en febrero), se usa el último día del mes.
 */
export function dueDateInMonth(yearMonth: YearMonth, dueDay: number): CalendarDate {
  assertDueDay(dueDay)
  const day = Math.min(dueDay, daysInMonth(yearMonth.year, yearMonth.month))
  return { year: yearMonth.year, month: yearMonth.month, day }
}

/** Próximo vencimiento a partir de hoy (incluye hoy). */
export function nextDueDate(today: CalendarDate, dueDay: number): CalendarDate {
  const thisMonth = dueDateInMonth(today, dueDay)
  if (compareDates(thisMonth, today) >= 0) return thisMonth
  return dueDateInMonth(addMonths(today, 1), dueDay)
}

/** Días calendario entre dos fechas (b - a). */
export function daysBetween(a: CalendarDate, b: CalendarDate): number {
  const msPerDay = 86_400_000
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / msPerDay)
}

export function assertDueDay(dueDay: number): void {
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new DomainError(`Día de vencimiento inválido: ${String(dueDay)}. Debe estar entre 1 y 31.`)
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}
