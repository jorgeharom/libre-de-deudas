import type { PinHasher } from '../../application/ports'
import type { PinHash } from '../../application/settings'
import { base64ToBytes, bytesToBase64, constantTimeEqual } from './encoding'

export const DEFAULT_PIN_ITERATIONS = 600_000
const MAX_ITERATIONS = 5_000_000
const HASH_BITS = 256

/** Guarda solo un hash PBKDF2-SHA256 con sal aleatoria; el PIN nunca se almacena. */
export class WebCryptoPinHasher implements PinHasher {
  private readonly iterations: number

  constructor(iterations: number = DEFAULT_PIN_ITERATIONS) {
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
      throw new Error('Cantidad de iteraciones inválida.')
    }
    this.iterations = iterations
  }

  async hash(pin: string): Promise<PinHash> {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const hash = await derive(pin, salt, this.iterations)
    return {
      algorithm: 'PBKDF2-SHA256',
      iterations: this.iterations,
      salt: bytesToBase64(salt),
      hash: bytesToBase64(hash),
    }
  }

  async verify(pin: string, stored: PinHash): Promise<boolean> {
    // El hash viene del almacenamiento: se revisa en tiempo de ejecución aunque el tipo lo garantice.
    const algorithm: string = stored.algorithm
    if (algorithm !== 'PBKDF2-SHA256' || stored.iterations < 1 || stored.iterations > MAX_ITERATIONS) {
      return false
    }
    try {
      const expected = base64ToBytes(stored.hash)
      const actual = await derive(pin, base64ToBytes(stored.salt), stored.iterations)
      return constantTimeEqual(actual, expected)
    } catch {
      return false
    }
  }
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS)
  return new Uint8Array(bits)
}
