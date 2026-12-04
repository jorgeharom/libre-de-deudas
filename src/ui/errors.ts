import {
  BackupError,
  ImportFileError,
  ImportValidationError,
  NotFoundError,
  PinLockedError,
  ValidationError,
} from '../application/errors'
import { DomainError } from '../domain/errors'
import { FileTooLargeError } from './platform'

/** Mensaje entendible para mostrar a la persona. Los errores inesperados se registran en la consola. */
export function describeError(error: unknown): string {
  if (
    error instanceof ValidationError ||
    error instanceof DomainError ||
    error instanceof NotFoundError ||
    error instanceof BackupError ||
    error instanceof ImportFileError ||
    error instanceof ImportValidationError ||
    error instanceof PinLockedError ||
    error instanceof FileTooLargeError
  ) {
    return error.message
  }
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'El teléfono no tiene espacio para guardar los datos.'
  }
  console.error(error)
  return 'Ocurrió un error inesperado. Intenta de nuevo.'
}
