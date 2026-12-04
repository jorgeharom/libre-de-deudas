import { useState, type SubmitEvent } from 'react'
import { PinLockedError } from '../application/errors'
import { useApp } from './AppContext'
import { describeError } from './errors'

/** Pantalla de bloqueo: pide el PIN antes de mostrar cualquier dato. */
export function LockScreen({ onUnlock }: { readonly onUnlock: () => void }) {
  const { container } = useApp()
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    if (busy || pin === '') return
    setBusy(true)
    try {
      if (await container.security.verifyPin(pin)) {
        onUnlock()
        return
      }
      setMessage('PIN incorrecto.')
    } catch (error) {
      setMessage(error instanceof PinLockedError ? error.message : describeError(error))
    } finally {
      setBusy(false)
    }
    setPin('')
  }

  return (
    <main className="lock">
      <form className="lock__form" onSubmit={submit} noValidate>
        <img src={`${import.meta.env.BASE_URL}pwa-192x192.png`} alt="" width="72" height="72" className="lock__logo" />
        <h1>Libre de Deudas</h1>
        <label htmlFor="unlock-pin">Ingresa tu PIN</label>
        <input
          id="unlock-pin"
          className="lock__input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          value={pin}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? 'unlock-message' : undefined}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/g, ''))
          }}
        />
        <p id="unlock-message" className="lock__message" role="alert">
          {message}
        </p>
        <button type="submit" className="button button--block" disabled={busy || pin.length < 4}>
          {busy ? 'Verificando…' : 'Desbloquear'}
        </button>
      </form>
    </main>
  )
}
