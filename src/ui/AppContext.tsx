import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { AppContainer } from '../app/container'
import { todayFrom, type AppData } from '../application/ports'
import type { CalendarDate } from '../domain/dates'

interface AppContextValue {
  readonly container: AppContainer
  readonly data: AppData
  readonly today: CalendarDate
  /** Vuelve a leer los datos guardados (después de cada cambio). */
  readonly refresh: () => Promise<void>
}

interface Snapshot {
  readonly data: AppData
  readonly today: CalendarDate
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ container, children }: { container: AppContainer; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (): Promise<Snapshot> => {
    const data = await container.store.readAll()
    return { data, today: todayFrom(container.clock) }
  }, [container])

  const refresh = useCallback(async () => {
    setSnapshot(await load())
  }, [load])

  useEffect(() => {
    let active = true
    load().then(
      (next) => {
        if (active) setSnapshot(next)
      },
      (error: unknown) => {
        console.error(error)
        if (active) setFailed(true)
      },
    )
    // Al volver a la app otro día, se actualiza "hoy" (vencimientos y plan).
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') {
        load().then(
          (next) => {
            if (active) setSnapshot(next)
          },
          (error: unknown) => {
            console.error(error)
          },
        )
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  if (failed) {
    return (
      <main className="splash" role="alert">
        <h1>No se pudieron cargar tus datos</h1>
        <p>Cierra la app y vuelve a abrirla. Si usas Safari en modo privado, ábrela en una pestaña normal.</p>
      </main>
    )
  }
  if (!snapshot) {
    return (
      <main className="splash" aria-busy="true">
        <p>Cargando…</p>
      </main>
    )
  }
  return (
    <AppContext.Provider value={{ container, data: snapshot.data, today: snapshot.today, refresh }}>
      {children}
    </AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp debe usarse dentro de AppProvider.')
  return value
}
