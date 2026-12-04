/** Datos de entrada inválidos. `fieldErrors` indica el problema de cada campo. */
export class ValidationError extends Error {
  override readonly name = 'ValidationError'
  readonly fieldErrors: Readonly<Record<string, string>>

  constructor(fieldErrors: Readonly<Record<string, string>>, message = 'Revisa los datos ingresados.') {
    super(message)
    this.fieldErrors = fieldErrors
  }
}

export class NotFoundError extends Error {
  override readonly name = 'NotFoundError'
}

/** El respaldo no se pudo leer: contraseña incorrecta, archivo dañado o de otra app. */
export class BackupError extends Error {
  override readonly name = 'BackupError'
}

/** Demasiados intentos de PIN fallidos: hay que esperar. */
export class PinLockedError extends Error {
  override readonly name = 'PinLockedError'
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super(`Demasiados intentos. Espera ${String(retryAfterSeconds)} segundos.`)
    this.retryAfterSeconds = retryAfterSeconds
  }
}
