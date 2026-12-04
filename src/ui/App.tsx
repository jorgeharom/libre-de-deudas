import { useEffect, useRef, useState } from 'react'
import { useApp } from './AppContext'
import { LockScreen } from './LockScreen'
import { Shell } from './Shell'

/** Tiempo fuera de la app tras el cual se vuelve a pedir el PIN. */
const AUTO_LOCK_AFTER_MS = 60_000

export function App() {
  const { data } = useApp()
  const pinEnabled = data.settings.pin !== null
  // Al abrir la app con PIN parte bloqueada; si el PIN se activa durante la sesión, no se bloquea de inmediato.
  const [locked, setLocked] = useState(pinEnabled)
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
        return
      }
      if (hiddenAt.current !== null && Date.now() - hiddenAt.current > AUTO_LOCK_AFTER_MS) setLocked(true)
      hiddenAt.current = null
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  if (pinEnabled && locked) {
    return (
      <LockScreen
        onUnlock={() => {
          setLocked(false)
        }}
      />
    )
  }
  return <Shell />
}
