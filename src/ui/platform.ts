/**
 * Adaptadores del navegador que usa la interfaz: entregar archivos
 * (compartir o descargar), leer archivos y pedir almacenamiento persistente.
 */
import type { GeneratedFile } from '../application/ports'

export type DeliveryResult = 'shared' | 'downloaded' | 'cancelled'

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
  if (file.size > maxBytes) throw new RangeError('El archivo es demasiado grande.')
  return file.text()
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
