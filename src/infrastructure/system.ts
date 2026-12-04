import type { Clock, IdGenerator } from '../application/ports'

export class SystemClock implements Clock {
  now(): Date {
    return new Date()
  }
}

/** Identificadores aleatorios (UUID v4) generados por el navegador. */
export class CryptoIdGenerator implements IdGenerator {
  newId(): string {
    return crypto.randomUUID()
  }
}
