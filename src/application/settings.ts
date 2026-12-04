import type { Pesos } from '../domain/money'
import type { PayoffStrategy } from '../domain/payoff/simulate'

/** Hash del PIN (nunca se guarda el PIN en sí). */
export interface PinHash {
  readonly algorithm: 'PBKDF2-SHA256'
  readonly iterations: number
  /** Sal aleatoria en base64. */
  readonly salt: string
  /** Hash derivado en base64. */
  readonly hash: string
}

export interface PlanPreferences {
  readonly strategy: PayoffStrategy
  /** Abono extra mensual sobre las cuotas mínimas. */
  readonly extraMonthly: Pesos
}

export interface Settings extends PlanPreferences {
  readonly pin: PinHash | null
  readonly failedPinAttempts: number
  /** Fecha ISO hasta la que el PIN está bloqueado por intentos fallidos. */
  readonly pinLockedUntil: string | null
  readonly lastBackupAt: string | null
}

export const DEFAULT_SETTINGS: Settings = {
  strategy: 'avalanche',
  extraMonthly: 0,
  pin: null,
  failedPinAttempts: 0,
  pinLockedUntil: null,
  lastBackupAt: null,
}
