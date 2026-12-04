/**
 * Formato de montos, tasas y fechas para Chile (es-CL). Funciones puras,
 * sin dependencias, usadas por la interfaz y por los textos que genera la app.
 */
import type { CalendarDate, YearMonth } from '../domain/dates'

const pesosFormatter = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
})

const integerFormatter = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })

const percentFormatter = new Intl.NumberFormat('es-CL', {
  style: 'percent',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const compactFormatter = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 })

const shortMonthYearFormatter = new Intl.DateTimeFormat('es-CL', { month: 'short', year: 'numeric', timeZone: 'UTC' })

const monthYearFormatter =new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDateFormatter = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** 1234567 → "$1.234.567"; -5000 → "-$5.000". */
export function formatPesos(value: number): string {
  return pesosFormatter.format(value)
}

/** 1234567 → "$1,2 M" (para ejes de gráficos). */
export function formatPesosCompact(value: number): string {
  return `$${compactFormatter.format(value)}`
}

/** {2029, 4} → "abr 2029". */
export function formatShortMonthYear(value: YearMonth): string {
  return shortMonthYearFormatter.format(new Date(Date.UTC(value.year, value.month - 1, 1)))
}

/** 1234567 → "1.234.567" (para mostrar dentro de un campo de texto). */
export function formatInteger(value: number): string {
  return integerFormatter.format(value)
}

/** 0.025 → "2,5 %". */
export function formatPercent(fraction: number): string {
  return percentFormatter.format(fraction)
}

/** {2029, 4} → "abril de 2029". */
export function formatMonthYear(value: YearMonth): string {
  return monthYearFormatter.format(new Date(Date.UTC(value.year, value.month - 1, 1)))
}

/** {2027, 1, 5} → "5 ene 2027". */
export function formatShortDate(value: CalendarDate): string {
  return shortDateFormatter.format(new Date(Date.UTC(value.year, value.month - 1, value.day)))
}

/** "julio de 2027" → "Julio de 2027" (solo la primera letra, para títulos). */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase('es-CL') + text.slice(1)
}

/** 26 → "2 años y 2 meses". */
export function formatDuration(months: number): string {
  if (months <= 0) return '0 meses'
  const years = Math.floor(months / 12)
  const rest = months % 12
  const parts: string[] = []
  if (years > 0) parts.push(`${String(years)} ${years === 1 ? 'año' : 'años'}`)
  if (rest > 0) parts.push(`${String(rest)} ${rest === 1 ? 'mes' : 'meses'}`)
  return parts.join(' y ')
}
