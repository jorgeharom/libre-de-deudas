/**
 * Conversión del texto que escribe la persona a números. Devuelven NaN
 * cuando el texto no es válido: el esquema de validación lo transforma en
 * un mensaje claro para el campo.
 */
import { formatInteger } from '../shared/format'

const MAX_MONEY_DIGITS = 13

/** "$ 1.234.567" → 1234567. Solo se aceptan dígitos (el peso no lleva decimales). */
export function parseMoneyInput(text: string): number {
  const cleaned = text.replace(/[\s$.]/g, '')
  if (!/^\d+$/.test(cleaned) || cleaned.length > MAX_MONEY_DIGITS) return Number.NaN
  return Number(cleaned)
}

/** Formatea mientras se escribe: "1234567" → "1.234.567". */
export function formatMoneyInput(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, MAX_MONEY_DIGITS)
  return digits === '' ? '' : formatInteger(Number(digits))
}

/** "2,5" o "2.5" o "2,5 %" → 0.025 (fracción). */
export function parsePercentInput(text: string): number {
  const cleaned = text.replace(/[\s%]/g, '').replace(',', '.')
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(cleaned)) return Number.NaN
  return Math.round(Number(cleaned) * 10_000) / 1_000_000
}

/** 0.025 → "2,5" (para precargar el campo al editar). */
export function percentToInput(fraction: number): string {
  return String(Math.round(fraction * 1_000_000) / 10_000).replace('.', ',')
}

/** Entero positivo; texto vacío → null (campo opcional). */
export function parseOptionalInteger(text: string): number | null {
  const cleaned = text.trim()
  if (cleaned === '') return null
  return /^\d{1,4}$/.test(cleaned) ? Number(cleaned) : Number.NaN
}

export function parseInteger(text: string): number {
  const cleaned = text.trim()
  return /^\d{1,4}$/.test(cleaned) ? Number(cleaned) : Number.NaN
}
