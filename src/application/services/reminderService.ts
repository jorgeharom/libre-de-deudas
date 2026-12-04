import { addMonths, compareDates, dueDateInMonth, toIsoDate, type CalendarDate } from '../../domain/dates'
import type { Debt } from '../../domain/debt'
import { formatPesos } from '../../shared/format'
import type { CalendarSerializer, Clock, GeneratedFile, ReminderEvent } from '../ports'
import { todayFrom } from '../ports'

export const REMINDER_MONTHS = 12

/**
 * Un recordatorio por deuda vigente y por mes, desde hoy y durante
 * `months` meses. No incluye saldos: solo el nombre y la cuota.
 */
export function buildReminderEvents(
  debts: readonly Debt[],
  today: CalendarDate,
  months: number = REMINDER_MONTHS,
): ReminderEvent[] {
  const events: ReminderEvent[] = []
  for (const debt of debts) {
    if (debt.balance === 0) continue
    // Se calculan months + 1 candidatos porque el de este mes puede haber pasado ya.
    const upcoming = Array.from({ length: months + 1 }, (_, offset) =>
      dueDateInMonth(addMonths(today, offset), debt.dueDay),
    )
      .filter((date) => compareDates(date, today) >= 0)
      .slice(0, months)
    for (const date of upcoming) {
      events.push({
        uid: `${debt.id}-${toIsoDate(date).slice(0, 7)}@libre-de-deudas`,
        date,
        title: `Vence: ${debt.name}`,
        description: `Cuota o pago mínimo: ${formatPesos(Math.min(debt.minimumPayment, debt.balance))}. Cuando pagues, regístralo en Libre de Deudas.`,
      })
    }
  }
  return events.sort((a, b) => compareDates(a.date, b.date) || a.uid.localeCompare(b.uid))
}

export interface ReminderServiceDeps {
  readonly clock: Clock
  readonly serializer: CalendarSerializer
}

/** Genera el archivo .ics con los vencimientos para agregarlos al calendario del teléfono. */
export class ReminderService {
  private readonly deps: ReminderServiceDeps

  constructor(deps: ReminderServiceDeps) {
    this.deps = deps
  }

  exportCalendar(debts: readonly Debt[]): GeneratedFile {
    const now = this.deps.clock.now()
    const events = buildReminderEvents(debts, todayFrom(this.deps.clock))
    return {
      filename: `vencimientos-${toIsoDate(todayFrom(this.deps.clock))}.ics`,
      mimeType: 'text/calendar',
      content: this.deps.serializer.serialize(events, now),
    }
  }
}
