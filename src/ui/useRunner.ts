import { useCallback } from 'react'
import { ValidationError } from '../application/errors'
import { useApp } from './AppContext'
import { useToast } from './components/Toast'
import { describeError } from './errors'

export type RunResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly fieldErrors: Readonly<Record<string, string>> }

/**
 * Ejecuta un caso de uso desde la interfaz: refresca los datos si sale bien,
 * devuelve los errores por campo si la entrada es inválida y muestra un
 * mensaje para cualquier otro error.
 */
export function useRunner() {
  const { refresh } = useApp()
  const { show } = useToast()

  return useCallback(
    async <T>(action: () => Promise<T>, successMessage?: string): Promise<RunResult<T>> => {
      try {
        const value = await action()
        await refresh()
        if (successMessage) show(successMessage, 'success')
        return { ok: true, value }
      } catch (error) {
        if (error instanceof ValidationError) {
          const fieldErrors = { ...error.fieldErrors }
          if (fieldErrors.form) show(fieldErrors.form, 'error')
          return { ok: false, fieldErrors }
        }
        show(describeError(error), 'error')
        return { ok: false, fieldErrors: {} }
      }
    },
    [refresh, show],
  )
}
