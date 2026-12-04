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

/** El archivo a importar no tiene el formato esperado o trae datos inválidos. */
export class ImportFileError extends Error {
  override readonly name = 'ImportFileError'
}

/** Errores por deuda al aplicar una importación: clave de la propuesta → errores por campo. */
export class ImportValidationError extends Error {
  override readonly name = 'ImportValidationError'
  readonly errorsByKey: Readonly<Record<string, Readonly<Record<string, string>>>>

  constructor(errorsByKey: Readonly<Record<string, Readonly<Record<string, string>>>>) {
    super('Revisa los datos marcados antes de importar.')
    this.errorsByKey = errorsByKey
  }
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
