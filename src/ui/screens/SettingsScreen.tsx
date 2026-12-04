import { useState, type SubmitEvent } from 'react'
import type { GeneratedFile } from '../../application/ports'
import { MAX_BACKUP_CHARS } from '../../application/services/backupService'
import { formatShortDate } from '../../shared/format'
import { useApp } from '../AppContext'
import { TextField } from '../components/fields'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { describeError } from '../errors'
import { deliverFile, isStandalone, readTextFile } from '../platform'
import { useRunner } from '../useRunner'

type Panel = 'none' | 'pin-enable' | 'pin-change' | 'pin-disable' | 'backup-export' | 'backup-import'

export function SettingsScreen() {
  const { container, data } = useApp()
  const { show } = useToast()
  const [panel, setPanel] = useState<Panel>('none')
  const pinEnabled = data.settings.pin !== null
  const activeDebts = data.debts.filter((debt) => debt.balance > 0)
  const close = (): void => {
    setPanel('none')
  }

  const exportCalendar = (preferShare: boolean): void => {
    // Se genera y entrega en el mismo toque: iOS solo permite compartir como respuesta directa a un toque.
    const file = container.reminders.exportCalendar(data.debts)
    deliverFile(file, preferShare).then(
      (result) => {
        if (result !== 'cancelled') show('Abre el archivo y toca "Agregar todo" para sumar los vencimientos al Calendario.')
      },
      (error: unknown) => {
        show(describeError(error), 'error')
      },
    )
  }

  return (
    <section className="screen" aria-labelledby="settings-title">
      <header className="screen__header">
        <h1 id="settings-title">Ajustes</h1>
      </header>

      <div className="card">
        <h2>Recordatorios de vencimientos</h2>
        <p className="muted">
          Agrega al Calendario del iPhone los vencimientos de los próximos 12 meses, con aviso el día antes y el mismo día
          a las 9:00. Si cambias una fecha de pago, vuelve a hacerlo.
        </p>
        <div className="actions actions--grid">
          <button
            type="button"
            className="button"
            disabled={activeDebts.length === 0}
            onClick={() => {
              exportCalendar(false)
            }}
          >
            Agregar al Calendario
          </button>
          <button
            type="button"
            className="button button--secondary"
            disabled={activeDebts.length === 0}
            onClick={() => {
              exportCalendar(true)
            }}
          >
            Compartir archivo
          </button>
        </div>
      </div>

      <div className="card">
        <h2>Bloqueo con PIN</h2>
        <p className="muted">
          {pinEnabled
            ? 'La app pide el PIN al abrirse y al volver después de 1 minuto.'
            : 'Pide un PIN al abrir la app, para que nadie vea tus deudas si toma tu teléfono.'}
        </p>
        <div className="actions actions--grid">
          {pinEnabled ? (
            <>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  setPanel('pin-change')
                }}
              >
                Cambiar PIN
              </button>
              <button
                type="button"
                className="button button--ghost-danger"
                onClick={() => {
                  setPanel('pin-disable')
                }}
              >
                Quitar PIN
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button"
              onClick={() => {
                setPanel('pin-enable')
              }}
            >
              Activar PIN
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Respaldo</h2>
        <p className="muted">
          Tus datos viven solo en este teléfono. Si borras la app o cambias de iPhone, se pierden. Guarda un respaldo
          cifrado en Archivos o iCloud Drive de vez en cuando.
        </p>
        <p className="muted">
          Último respaldo:{' '}
          {data.settings.lastBackupAt ? formatShortDate(isoToCalendarDate(data.settings.lastBackupAt)) : 'nunca'}
        </p>
        <div className="actions actions--grid">
          <button
            type="button"
            className="button"
            onClick={() => {
              setPanel('backup-export')
            }}
          >
            Crear respaldo
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setPanel('backup-import')
            }}
          >
            Restaurar
          </button>
        </div>
      </div>

      <div className="card">
        <h2>Privacidad</h2>
        <ul className="bullets">
          <li>Todo se guarda solo en este teléfono. No hay servidor, cuentas ni publicidad.</li>
          <li>La app no pide ni guarda tus claves del banco.</li>
          <li>Los recordatorios del Calendario incluyen el nombre de la deuda y la cuota, no el saldo.</li>
        </ul>
        {!isStandalone() && (
          <p className="notice">
            Para instalarla: en Safari toca el botón Compartir y luego "Agregar a pantalla de inicio". Así funciona sin
            internet y el iPhone conserva mejor tus datos.
          </p>
        )}
        <p className="disclaimer">
          Versión {__APP_VERSION__}. Los cálculos son estimaciones y no constituyen asesoría financiera.
        </p>
      </div>

      <Sheet open={panel === 'pin-enable'} title="Activar PIN" onClose={close}>
        <PinForm mode="enable" onDone={close} />
      </Sheet>
      <Sheet open={panel === 'pin-change'} title="Cambiar PIN" onClose={close}>
        <PinForm mode="change" onDone={close} />
      </Sheet>
      <Sheet open={panel === 'pin-disable'} title="Quitar PIN" onClose={close}>
        <PinForm mode="disable" onDone={close} />
      </Sheet>
      <Sheet open={panel === 'backup-export'} title="Crear respaldo cifrado" onClose={close}>
        <BackupExportForm onDone={close} />
      </Sheet>
      <Sheet open={panel === 'backup-import'} title="Restaurar respaldo" onClose={close}>
        <BackupImportForm onDone={close} />
      </Sheet>
    </section>
  )
}

function isoToCalendarDate(iso: string): { year: number; month: number; day: number } {
  const date = new Date(iso)
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}

function PinForm({ mode, onDone }: { readonly mode: 'enable' | 'change' | 'disable'; readonly onDone: () => void }) {
  const { container } = useApp()
  const run = useRunner()
  const [currentPin, setCurrentPin] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    if (mode !== 'disable' && pin !== confirm) {
      setErrors({ confirm: 'Los PIN no coinciden.' })
      return
    }
    setBusy(true)
    const security = container.security
    const result =
      mode === 'enable'
        ? await run(() => security.enablePin(pin), 'PIN activado.')
        : mode === 'change'
          ? await run(() => security.changePin(currentPin, pin), 'PIN cambiado.')
          : await run(() => security.disablePin(currentPin), 'PIN desactivado.')
    setBusy(false)
    if (result.ok) onDone()
    else setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate>
      {mode !== 'enable' && (
        <TextField
          label="PIN actual"
          type="password"
          inputMode="numeric"
          value={currentPin}
          onChange={setCurrentPin}
          maxLength={8}
          error={errors.currentPin}
        />
      )}
      {mode !== 'disable' && (
        <>
          <TextField
            label="PIN nuevo (4 a 8 números)"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={setPin}
            maxLength={8}
            autoComplete="new-password"
            error={errors.pin}
          />
          <TextField
            label="Repite el PIN nuevo"
            type="password"
            inputMode="numeric"
            value={confirm}
            onChange={setConfirm}
            maxLength={8}
            autoComplete="new-password"
            error={errors.confirm}
          />
          <p className="muted">Si olvidas el PIN tendrás que borrar los datos de la app. Guarda un respaldo.</p>
        </>
      )}
      <div className="actions">
        <button type="button" className="button button--secondary" onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" className={mode === 'disable' ? 'button button--danger' : 'button'} disabled={busy}>
          {busy ? 'Verificando…' : mode === 'disable' ? 'Quitar PIN' : 'Guardar PIN'}
        </button>
      </div>
    </form>
  )
}

function BackupExportForm({ onDone }: { readonly onDone: () => void }) {
  const { container } = useApp()
  const run = useRunner()
  const { show } = useToast()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<GeneratedFile | null>(null)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    if (password !== confirm) {
      setErrors({ confirm: 'Las contraseñas no coinciden.' })
      return
    }
    setBusy(true)
    const result = await run(() => container.backup.exportBackup(password))
    setBusy(false)
    if (result.ok) setFile(result.value)
    else setErrors(result.fieldErrors)
  }

  const save = (): void => {
    if (!file) return
    deliverFile(file, true).then(
      async (delivery) => {
        if (delivery === 'cancelled') return
        await run(() => container.backup.markBackupCompleted(), 'Respaldo guardado.')
        onDone()
      },
      (error: unknown) => {
        show(describeError(error), 'error')
      },
    )
  }

  if (file) {
    return (
      <div>
        <p>El respaldo está listo y cifrado con tu contraseña.</p>
        <p className="muted">Elige "Guardar en Archivos" y déjalo en iCloud Drive para no perderlo si cambias de teléfono.</p>
        <div className="actions">
          <button type="button" className="button button--secondary" onClick={onDone}>
            Cerrar
          </button>
          <button type="button" className="button" onClick={save}>
            Guardar archivo
          </button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="muted">
        La contraseña protege el archivo. Sin ella no se puede restaurar, y nadie (ni tú) puede recuperarla.
      </p>
      <TextField
        label="Contraseña del respaldo (mínimo 8 caracteres)"
        type="password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        maxLength={128}
        error={errors.password}
      />
      <TextField
        label="Repite la contraseña"
        type="password"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
        maxLength={128}
        error={errors.confirm}
      />
      <div className="actions">
        <button type="button" className="button button--secondary" onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Cifrando…' : 'Crear respaldo'}
        </button>
      </div>
    </form>
  )
}

function BackupImportForm({ onDone }: { readonly onDone: () => void }) {
  const { container } = useApp()
  const run = useRunner()
  const { show } = useToast()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const restore = async (): Promise<void> => {
    if (!selectedFile) return
    setConfirming(false)
    setBusy(true)
    let content: string
    try {
      content = await readTextFile(selectedFile, MAX_BACKUP_CHARS)
    } catch (error) {
      setBusy(false)
      show(error instanceof RangeError ? error.message : describeError(error), 'error')
      return
    }
    const result = await run(() => container.backup.importBackup(content, password))
    setBusy(false)
    if (result.ok) {
      const { debts, payments, budgetItems } = result.value
      show(`Respaldo restaurado: ${String(debts)} deudas, ${String(payments)} pagos y ${String(budgetItems)} ítems de presupuesto.`)
      onDone()
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (selectedFile && password) setConfirming(true)
      }}
      noValidate
    >
      <div className="field">
        <label htmlFor="backup-file">Archivo de respaldo (.json)</label>
        <input
          id="backup-file"
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            setSelectedFile(event.target.files?.[0] ?? null)
          }}
        />
      </div>
      <TextField label="Contraseña del respaldo" type="password" value={password} onChange={setPassword} maxLength={128} />
      <div className="actions">
        <button type="button" className="button button--secondary" onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" className="button" disabled={!selectedFile || password === '' || busy}>
          {busy ? 'Restaurando…' : 'Restaurar'}
        </button>
      </div>
      <ConfirmSheet
        open={confirming}
        title="¿Reemplazar tus datos?"
        message="Todo lo que tienes ahora en la app se reemplazará por el contenido del respaldo. Tu PIN se mantiene."
        confirmLabel="Reemplazar"
        destructive
        onClose={() => {
          setConfirming(false)
        }}
        onConfirm={() => {
          void restore()
        }}
      />
    </form>
  )
}
