import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

type ToastTone = 'success' | 'error'

interface ToastMessage {
  readonly id: number
  readonly text: string
  readonly tone: ToastTone
}

interface ToastContextValue {
  readonly show: (text: string, tone?: ToastTone) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)
const DURATION_MS = 4000

/** Mensajes breves de confirmación o error, anunciados también a lectores de pantalla. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<ToastMessage | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const counter = useRef(0)

  const show = useCallback((text: string, tone: ToastTone = 'success') => {
    counter.current += 1
    setMessage({ id: counter.current, text, tone })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setMessage(null)
    }, DURATION_MS)
  }, [])

  const value = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {message && (
          <p key={message.id} className={`toast toast--${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast debe usarse dentro de ToastProvider.')
  return value
}
