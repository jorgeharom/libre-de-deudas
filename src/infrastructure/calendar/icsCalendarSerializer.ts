import type { CalendarSerializer, ReminderEvent } from '../../application/ports'
import type { CalendarDate } from '../../domain/dates'

/**
 * Genera un archivo iCalendar (RFC 5545) que el iPhone abre con la app
 * Calendario. Cada vencimiento es un evento de día completo con dos avisos:
 * el día anterior a las 9:00 y el mismo día a las 9:00.
 */
export class IcsCalendarSerializer implements CalendarSerializer {
  serialize(events: readonly ReminderEvent[], generatedAt: Date): string {
    const stamp = formatUtcDateTime(generatedAt)
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Libre de Deudas//ES',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Vencimientos de deudas',
    ]
    for (const event of events) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${escapeText(event.uid)}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${formatDate(event.date)}`,
        `DTEND;VALUE=DATE:${formatDate(nextDay(event.date))}`,
        `SUMMARY:${escapeText(event.title)}`,
        `DESCRIPTION:${escapeText(event.description)}`,
        'TRANSP:TRANSPARENT',
        ...alarm(event.title, '-PT15H'),
        ...alarm(event.title, 'PT9H'),
        'END:VEVENT',
      )
    }
    lines.push('END:VCALENDAR')
    return lines.map(foldLine).join('\r\n') + '\r\n'
  }
}

function alarm(title: string, trigger: string): string[] {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, `TRIGGER:${trigger}`, 'END:VALARM']
}

/** Escapa los caracteres especiales de iCalendar y elimina caracteres de control. */
export function escapeText(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/** Corta líneas de más de 75 bytes (UTF-8) sin partir caracteres, como exige el estándar. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let currentBytes = 0
  for (const char of line) {
    const charBytes = encoder.encode(char).length
    const limit = parts.length === 0 ? 75 : 74 // las líneas de continuación empiezan con un espacio
    if (currentBytes + charBytes > limit) {
      parts.push(current)
      current = ''
      currentBytes = 0
    }
    current += char
    currentBytes += charBytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function formatDate(date: CalendarDate): string {
  return `${String(date.year).padStart(4, '0')}${pad2(date.month)}${pad2(date.day)}`
}

function nextDay(date: CalendarDate): CalendarDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1))
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }
}

function formatUtcDateTime(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}
