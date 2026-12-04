import { MAX_INSTALLMENTS, MAX_MONTHLY_RATE } from '../debt'
import { DomainError } from '../errors'
import { assertValidPesos, type Pesos } from '../money'

/**
 * Calcula la tasa mensual implícita de un crédito en cuotas fijas a partir
 * del saldo que se debe hoy, el valor de la cuota y las cuotas que faltan
 * (fórmula de anualidad: saldo = cuota · (1 − (1 + r)^−n) / r).
 *
 * Sirve cuando la persona no conoce la tasa. Devuelve una fracción con
 * 4 decimales (0.0215 = 2,15 % mensual) o null si los datos no calzan con
 * ninguna tasa razonable (entre 0 % y 15 % mensual).
 */
export function impliedMonthlyRate(balance: Pesos, installment: Pesos, remainingInstallments: number): number | null {
  assertValidPesos(balance, 'Saldo')
  assertValidPesos(installment, 'Cuota')
  if (!Number.isInteger(remainingInstallments) || remainingInstallments < 1 || remainingInstallments > MAX_INSTALLMENTS) {
    throw new DomainError('Las cuotas restantes no son válidas.')
  }
  if (balance === 0 || installment === 0) return null

  const totalToPay = installment * remainingInstallments
  // Si las cuotas suman menos que el saldo, no hay tasa que lo explique.
  if (totalToPay < balance) return null
  if (totalToPay === balance) return 0

  const presentValue = (rate: number): number =>
    rate === 0 ? totalToPay : (installment * (1 - Math.pow(1 + rate, -remainingInstallments))) / rate

  // El valor presente baja a medida que sube la tasa: búsqueda binaria.
  if (presentValue(MAX_MONTHLY_RATE) > balance) return null
  let low = 0
  let high = MAX_MONTHLY_RATE
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2
    if (presentValue(mid) > balance) low = mid
    else high = mid
  }
  return Math.round(((low + high) / 2) * 10_000) / 10_000
}
