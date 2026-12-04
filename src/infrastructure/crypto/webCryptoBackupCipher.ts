import { z } from 'zod'
import { BackupError } from '../../application/errors'
import type { BackupCipher } from '../../application/ports'
import { base64ToBytes, bytesToBase64 } from './encoding'

/**
 * Cifrado de respaldos con Web Crypto (nativo del navegador):
 * - La clave se deriva de la contraseña con PBKDF2-SHA256 (600.000 iteraciones,
 *   recomendación de OWASP) y una sal aleatoria de 16 bytes.
 * - Los datos se cifran con AES-GCM de 256 bits, que además detecta cualquier
 *   modificación del archivo.
 */
export const DEFAULT_BACKUP_ITERATIONS = 600_000
/** Tope para que un archivo manipulado no pueda colgar el teléfono. */
const MAX_ITERATIONS = 5_000_000
const FORMAT = 'libre-de-deudas-backup'
const VERSION = 1
const ADDITIONAL_DATA = new TextEncoder().encode(`${FORMAT}/v${String(VERSION)}`)

const base64String = z.string().max(30_000_000)

const envelopeSchema = z.strictObject({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  kdf: z.strictObject({
    name: z.literal('PBKDF2'),
    hash: z.literal('SHA-256'),
    iterations: z.number().int().min(1).max(MAX_ITERATIONS),
    salt: base64String,
  }),
  cipher: z.strictObject({
    name: z.literal('AES-GCM'),
    iv: base64String,
  }),
  data: base64String,
})

type Envelope = z.infer<typeof envelopeSchema>

export class WebCryptoBackupCipher implements BackupCipher {
  private readonly iterations: number

  constructor(iterations: number = DEFAULT_BACKUP_ITERATIONS) {
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
      throw new Error('Cantidad de iteraciones inválida.')
    }
    this.iterations = iterations
  }

  async encrypt(plaintext: string, password: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await deriveKey(password, salt, this.iterations)
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: ADDITIONAL_DATA },
      key,
      new TextEncoder().encode(plaintext),
    )
    const envelope: Envelope = {
      format: FORMAT,
      version: VERSION,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: this.iterations, salt: bytesToBase64(salt) },
      cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
      data: bytesToBase64(new Uint8Array(ciphertext)),
    }
    return JSON.stringify(envelope)
  }

  async decrypt(payload: string, password: string): Promise<string> {
    const envelope = parseEnvelope(payload)
    let salt: Uint8Array<ArrayBuffer>
    let iv: Uint8Array<ArrayBuffer>
    let data: Uint8Array<ArrayBuffer>
    try {
      salt = base64ToBytes(envelope.kdf.salt)
      iv = base64ToBytes(envelope.cipher.iv)
      data = base64ToBytes(envelope.data)
    } catch {
      throw new BackupError('El respaldo está dañado.')
    }
    if (salt.length < 16 || iv.length !== 12) throw new BackupError('El respaldo está dañado.')

    try {
      const key = await deriveKey(password, salt, envelope.kdf.iterations)
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: ADDITIONAL_DATA }, key, data)
      return new TextDecoder('utf-8', { fatal: true }).decode(plaintext)
    } catch {
      throw new BackupError('Contraseña incorrecta o archivo dañado.')
    }
  }
}

function parseEnvelope(payload: string): Envelope {
  let json: unknown
  try {
    json = JSON.parse(payload)
  } catch {
    throw new BackupError('El archivo no es un respaldo de Libre de Deudas.')
  }
  const result = envelopeSchema.safeParse(json)
  if (!result.success) throw new BackupError('El archivo no es un respaldo de Libre de Deudas.')
  return result.data
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
