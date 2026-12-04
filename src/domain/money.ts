import { DomainError } from './errors'

/**
 * Monto en pesos chilenos (CLP). El peso no tiene decimales, por eso los
 * montos se guardan siempre como enteros: así se evitan errores de redondeo
 * de los números con coma flotante.
 */
export type Pesos = number

/** Tope de cordura (un billón de pesos) para atrapar errores de tipeo. */
export const MAX_PESOS = 1_000_000_000_000

export function isValidPesos(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_PESOS
}

export function assertValidPesos(value: number, field: string): void {
  if (!isValidPesos(value)) {
    throw new DomainError(`${field}: monto inválido (${String(value)}). Debe ser un entero entre 0 y ${String(MAX_PESOS)}.`)
  }
}

export function sumPesos(values: readonly Pesos[]): Pesos {
  return values.reduce((total, value) => total + value, 0)
}
