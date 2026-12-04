/**
 * Adaptadores del navegador que usa la interfaz: entregar archivos
 * (compartir o descargar), leer archivos y pedir almacenamiento persistente.
 */
import type { GeneratedFile } from '../application/ports'

export type DeliveryResult = 'shared' | 'downloaded' | 'cancelled'

/** El archivo elegido supera el tamaño permitido. */
export class FileTooLargeError extends Error {
  override readonly name = 'FileTooLargeError'
  constructor() {
    super('El archivo es demasiado grande.')
  }
}

/**
 * Entrega un archivo generado. Con `preferShare`, en iPhone abre el menú
 * Compartir (permite "Guardar en Archivos"); si no se puede, lo descarga.
 */
export async function deliverFile(file: GeneratedFile, preferShare: boolean): Promise<DeliveryResult> {
  const blob = new Blob([file.content], { type: file.mimeType })
  if (preferShare && typeof navigator.canShare === 'function') {
    const shareable = new File([blob], file.filename, { type: file.mimeType })
    if (navigator.canShare({ files: [shareable] })) {
      try {
        await navigator.share({ files: [shareable], title: file.filename })
        return 'shared'
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
        // Si compartir falla por otro motivo, se intenta la descarga normal.
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 60_000)
  return 'downloaded'
}

/** Lee un archivo de texto elegido por la persona, con tope de tamaño. */
export async function readTextFile(file: File, maxBytes: number): Promise<string> {
  if (file.size > maxBytes) throw new FileTooLargeError()
  return file.text()
}

/**
 * Lee un archivo de texto como UTF-8 y, si no es UTF-8 válido, como
 * Windows-1252 (el formato que usa Excel en Chile para los CSV con tildes).
 */
export async function readTextFileAnyEncoding(file: File, maxBytes: number): Promise<string> {
  if (file.size > maxBytes) throw new FileTooLargeError()
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Pide al navegador que no borre los datos de la app para liberar espacio. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator.storage.persist !== 'function') return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

/** true si la app está abierta como app instalada (desde la pantalla de inicio). */
export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}
