import { assertDueDay } from './dates'
import { DomainError } from './errors'
import { assertValidPesos, type Pesos } from './money'

export const DEBT_KINDS = [
  'tarjeta',
  'linea',
  'consumo',
  'avance',
  'casa-comercial',
  'automotriz',
  'hipotecario',
  'personal',
  'otro',
] as const

export type DebtKind = (typeof DEBT_KINDS)[number]

/**
 * Tasa mensual máxima aceptada (15 %). Ningún crédito legal en Chile se le
 * acerca; un valor mayor casi seguro es un error de tipeo (p. ej. 25 en vez de 2,5).
 */
export const MAX_MONTHLY_RATE = 0.15

export const MAX_DEBT_NAME_LENGTH = 60
export const MAX_INSTALLMENTS = 600

/** Límites de las referencias a operaciones del informe de deudas (CMF). */
export const MAX_SOURCE_REFS = 20
export const MAX_SOURCE_REF_LENGTH = 64
/** Letras, números, espacios y guiones: el formato de los códigos de operación. */
export const SOURCE_REF_PATTERN = /^[A-Za-z0-9 -]+$/

export interface Debt {
  readonly id: string
  /** Nombre que reconoce la persona, p. ej. "Tarjeta Banco Estado". */
  readonly name: string
  readonly kind: DebtKind
  /** Saldo que se debe hoy (no la suma de cuotas futuras). */
  readonly balance: Pesos
  /** Saldo al registrar la deuda; sirve para medir el avance. */
  readonly originalBalance: Pesos
  /** Tasa de interés mensual como fracción: 0.025 = 2,5 % mensual. */
  readonly monthlyRate: number
  /** Cuota o pago mínimo que se paga cada mes. */
  readonly minimumPayment: Pesos
  /** Día del mes en que vence el pago (1 a 31). */
  readonly dueDay: number
  /** Cuotas que faltan, si es un crédito en cuotas fijas. */
  readonly remainingInstallments: number | null
  /**
   * Códigos de las operaciones del informe de deudas de la CMF que forman
   * esta deuda (una tarjeta puede venir en varias líneas). Vacío si se
   * registró a mano. Permite actualizar el saldo al importar un informe nuevo.
   */
  readonly sourceRefs: readonly string[]
  /** Fecha y hora ISO 8601. */
  readonly createdAt: string
  readonly updatedAt: string
}

/** Verifica todas las invariantes de una deuda. Lanza DomainError si alguna falla. */
export function assertValidDebt(debt: Debt): void {
  if (debt.id.trim() === '') throw new DomainError('La deuda no tiene identificador.')
  const name = debt.name.trim()
  if (name === '' || name.length > MAX_DEBT_NAME_LENGTH) {
    throw new DomainError(`El nombre debe tener entre 1 y ${String(MAX_DEBT_NAME_LENGTH)} caracteres.`)
  }
  assertValidPesos(debt.balance, 'Saldo')
  assertValidPesos(debt.originalBalance, 'Saldo original')
  assertValidPesos(debt.minimumPayment, 'Cuota')
  if (!Number.isFinite(debt.monthlyRate) || debt.monthlyRate < 0 || debt.monthlyRate > MAX_MONTHLY_RATE) {
    throw new DomainError('La tasa mensual debe estar entre 0 % y 15 %.')
  }
  assertDueDay(debt.dueDay)
  if (
    debt.remainingInstallments !== null &&
    (!Number.isInteger(debt.remainingInstallments) ||
      debt.remainingInstallments < 1 ||
      debt.remainingInstallments > MAX_INSTALLMENTS)
  ) {
    throw new DomainError(`Las cuotas restantes deben estar entre 1 y ${String(MAX_INSTALLMENTS)}.`)
  }
  assertValidSourceRefs(debt.sourceRefs)
}

export function assertValidSourceRefs(refs: readonly string[]): void {
  if (refs.length > MAX_SOURCE_REFS) throw new DomainError('La deuda tiene demasiadas referencias de operación.')
  for (const ref of refs) {
    if (ref.length === 0 || ref.length > MAX_SOURCE_REF_LENGTH || !SOURCE_REF_PATTERN.test(ref)) {
      throw new DomainError('Una referencia de operación no es válida.')
    }
  }
  if (new Set(refs).size !== refs.length) throw new DomainError('La deuda tiene referencias de operación repetidas.')
}

/** Une referencias sin repetir, conservando el orden. */
export function mergeSourceRefs(current: readonly string[], incoming: readonly string[]): string[] {
  return [...new Set([...current, ...incoming])]
}

/** true si la deuda viene de alguna de esas operaciones del informe. */
export function matchesAnySourceRef(debt: Pick<Debt, 'sourceRefs'>, refs: readonly string[]): boolean {
  return refs.some((ref) => debt.sourceRefs.includes(ref))
}

export function isPaidOff(debt: Pick<Debt, 'balance'>): boolean {
  return debt.balance === 0
}

/** Interés de un mes sobre el saldo actual, redondeado al peso. */
export function monthlyInterest(debt: Pick<Debt, 'balance' | 'monthlyRate'>): Pesos {
  return Math.round(debt.balance * debt.monthlyRate)
}

/**
 * Indica si la cuota alcanza a cubrir los intereses del mes. Si no alcanza,
 * la deuda nunca baja pagando solo esa cuota.
 */
export function paymentCoversInterest(debt: Pick<Debt, 'balance' | 'monthlyRate' | 'minimumPayment'>): boolean {
  return isPaidOff(debt) || debt.minimumPayment > monthlyInterest(debt)
}

/** Nuevo estado de la deuda tras abonar `amount`. No permite pagar más que el saldo. */
export function applyPayment(debt: Debt, amount: Pesos, nowIso: string): Debt {
  assertValidPesos(amount, 'Pago')
  if (amount === 0) throw new DomainError('El pago debe ser mayor que cero.')
  if (amount > debt.balance) throw new DomainError('El pago no puede ser mayor que el saldo de la deuda.')
  return { ...debt, balance: debt.balance - amount, updatedAt: nowIso }
}

/** Deshace un pago (por ejemplo, si se registró por error). */
export function revertPayment(debt: Debt, amount: Pesos, nowIso: string): Debt {
  assertValidPesos(amount, 'Pago')
  const balance = debt.balance + amount
  assertValidPesos(balance, 'Saldo')
  return { ...debt, balance, updatedAt: nowIso }
}

/** Reemplaza el saldo con el que aparece en el estado de cuenta. */
export function updateBalance(debt: Debt, balance: Pesos, nowIso: string): Debt {
  assertValidPesos(balance, 'Saldo')
  return { ...debt, balance, updatedAt: nowIso }
}

/** Avance de pago entre 0 y 1 para un grupo de deudas. */
export function payoffProgress(debts: readonly Pick<Debt, 'balance' | 'originalBalance'>[]): number {
  const original = debts.reduce((total, debt) => total + debt.originalBalance, 0)
  if (original === 0) return 0
  const current = debts.reduce((total, debt) => total + debt.balance, 0)
  return Math.min(1, Math.max(0, 1 - current / original))
}
