import { isIsoDate } from './dates'
import { DomainError } from './errors'
import { assertValidPesos, type Pesos } from './money'

export const MAX_NOTE_LENGTH = 120

/** Pago registrado a una deuda. */
export interface Payment {
  readonly id: string
  readonly debtId: string
  readonly amount: Pesos
  /** Fecha del pago, AAAA-MM-DD. */
  readonly date: string
  readonly note: string
  readonly createdAt: string
}

export function assertValidPayment(payment: Payment): void {
  if (payment.id.trim() === '' || payment.debtId.trim() === '') {
    throw new DomainError('El pago no tiene identificadores válidos.')
  }
  assertValidPesos(payment.amount, 'Pago')
  if (payment.amount === 0) throw new DomainError('El pago debe ser mayor que cero.')
  if (!isIsoDate(payment.date)) throw new DomainError('La fecha del pago no es válida.')
  if (payment.note.length > MAX_NOTE_LENGTH) {
    throw new DomainError(`La nota no puede superar ${String(MAX_NOTE_LENGTH)} caracteres.`)
  }
}
