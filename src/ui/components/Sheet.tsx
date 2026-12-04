import { useEffect, useId, useRef, type ReactNode } from 'react'

interface SheetProps {
  readonly open: boolean
  readonly title: string
  readonly onClose: () => void
  readonly children: ReactNode
}

/**
 * Hoja modal que sube desde abajo (estilo iOS). Usa <dialog>, que maneja el
 * foco y la tecla Escape. El contenido se monta solo cuando está abierta, así
 * cada formulario parte limpio.
 */
export function Sheet({ open, title, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // Tocar fuera del contenido (el fondo oscuro) cierra la hoja.
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="sheet__content">
        <header className="sheet__header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        {open && <div className="sheet__body">{children}</div>}
      </div>
    </dialog>
  )
}

interface ConfirmSheetProps {
  readonly open: boolean
  readonly title: string
  readonly message: string
  readonly confirmLabel: string
  readonly destructive?: boolean
  readonly onConfirm: () => void
  readonly onClose: () => void
}

export function ConfirmSheet({ open, title, message, confirmLabel, destructive = false, onConfirm, onClose }: ConfirmSheetProps) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <p>{message}</p>
      <div className="actions">
        <button type="button" className="button button--secondary" onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className={destructive ? 'button button--danger' : 'button'}
          onClick={() => {
            onConfirm()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}
