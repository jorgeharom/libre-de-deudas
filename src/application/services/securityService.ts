import { z } from 'zod'
import { PinLockedError, ValidationError } from '../errors'
import type { Clock, PinHasher, SettingsRepository } from '../ports'
import { parseInput, pinSchema } from '../schemas'
import type { Settings } from '../settings'

/** Intentos fallidos permitidos antes del primer bloqueo temporal. */
export const FREE_PIN_ATTEMPTS = 5
export const BASE_LOCK_SECONDS = 30
export const MAX_LOCK_SECONDS = 15 * 60

export interface SecurityServiceDeps {
  readonly settings: SettingsRepository
  readonly hasher: PinHasher
  readonly clock: Clock
}

/**
 * PIN de bloqueo de la app. Es una barrera de privacidad (que nadie vea tus
 * deudas si toma tu teléfono desbloqueado); la protección de fondo es el
 * bloqueo del propio iPhone. Los intentos fallidos se castigan con esperas
 * crecientes que sobreviven a recargar la app.
 */
export class SecurityService {
  private readonly deps: SecurityServiceDeps

  constructor(deps: SecurityServiceDeps) {
    this.deps = deps
  }

  async isPinEnabled(): Promise<boolean> {
    return (await this.deps.settings.load()).pin !== null
  }

  async enablePin(newPin: string): Promise<void> {
    const { pin } = parseInput(z.object({ pin: pinSchema }), { pin: newPin })
    const settings = await this.deps.settings.load()
    if (settings.pin !== null) throw new ValidationError({ pin: 'Ya tienes un PIN. Usa "Cambiar PIN".' })
    await this.saveNewPin(settings, pin)
  }

  async changePin(currentPin: string, newPin: string): Promise<void> {
    const { pin } = parseInput(z.object({ pin: pinSchema }), { pin: newPin })
    if (!(await this.verifyPin(currentPin))) throw new ValidationError({ currentPin: 'El PIN actual no es correcto.' })
    await this.saveNewPin(await this.deps.settings.load(), pin)
  }

  async disablePin(currentPin: string): Promise<void> {
    if (!(await this.verifyPin(currentPin))) throw new ValidationError({ currentPin: 'El PIN actual no es correcto.' })
    const settings = await this.deps.settings.load()
    await this.deps.settings.save({ ...settings, pin: null, failedPinAttempts: 0, pinLockedUntil: null })
  }

  /**
   * Verifica el PIN. Devuelve false si es incorrecto y lanza PinLockedError
   * si hay que esperar por demasiados intentos. Sin PIN configurado, devuelve true.
   */
  async verifyPin(candidate: string): Promise<boolean> {
    const settings = await this.deps.settings.load()
    if (settings.pin === null) return true

    const now = this.deps.clock.now()
    const remaining = secondsUntil(settings.pinLockedUntil, now)
    if (remaining > MAX_LOCK_SECONDS) {
      // El reloj del teléfono retrocedió: se acota la espera para no bloquear para siempre.
      const pinLockedUntil = new Date(now.getTime() + MAX_LOCK_SECONDS * 1000).toISOString()
      await this.deps.settings.save({ ...settings, pinLockedUntil })
      throw new PinLockedError(MAX_LOCK_SECONDS)
    }
    if (remaining > 0) throw new PinLockedError(remaining)

    const ok = pinSchema.safeParse(candidate).success && (await this.deps.hasher.verify(candidate, settings.pin))
    if (ok) {
      if (settings.failedPinAttempts > 0 || settings.pinLockedUntil !== null) {
        await this.deps.settings.save({ ...settings, failedPinAttempts: 0, pinLockedUntil: null })
      }
      return true
    }

    const failedPinAttempts = settings.failedPinAttempts + 1
    const lockSeconds = lockDurationSeconds(failedPinAttempts)
    await this.deps.settings.save({
      ...settings,
      failedPinAttempts,
      pinLockedUntil: lockSeconds > 0 ? new Date(now.getTime() + lockSeconds * 1000).toISOString() : null,
    })
    return false
  }

  private async saveNewPin(settings: Settings, pin: string): Promise<void> {
    const hash = await this.deps.hasher.hash(pin)
    await this.deps.settings.save({ ...settings, pin: hash, failedPinAttempts: 0, pinLockedUntil: null })
  }
}

/** 0 s en los primeros intentos; luego 30 s, 60 s, 120 s... hasta 15 minutos. */
export function lockDurationSeconds(failedAttempts: number): number {
  if (failedAttempts < FREE_PIN_ATTEMPTS) return 0
  const exponent = Math.min(failedAttempts - FREE_PIN_ATTEMPTS, 10)
  return Math.min(MAX_LOCK_SECONDS, BASE_LOCK_SECONDS * 2 ** exponent)
}

function secondsUntil(isoDate: string | null, now: Date): number {
  if (isoDate === null) return 0
  const until = Date.parse(isoDate)
  if (Number.isNaN(until)) return 0
  return Math.max(0, Math.ceil((until - now.getTime()) / 1000))
}
