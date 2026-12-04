import { useMemo } from 'react'
import { buildPlanComparison } from '../../application/services/planService'
import { compareDates, daysBetween, nextDueDate } from '../../domain/dates'
import { paymentCoversInterest, payoffProgress } from '../../domain/debt'
import { sumPesos } from '../../domain/money'
import { capitalizeFirst, formatDuration, formatMonthYear, formatPesos, formatShortDate } from '../../shared/format'
import { useApp } from '../AppContext'
import { Icon } from '../components/icons'
import { STRATEGY_LABELS } from '../labels'
import type { NavigateOptions, Tab } from '../Shell'

const UPCOMING_LIMIT = 4
const BACKUP_REMINDER_DAYS = 30

interface SummaryScreenProps {
  readonly onNavigate: (tab: Tab, options?: NavigateOptions) => void
}

export function SummaryScreen({ onNavigate }: SummaryScreenProps) {
  const { data, today } = useApp()
  const activeDebts = useMemo(() => data.debts.filter((debt) => debt.balance > 0), [data.debts])
  const plan = useMemo(
    () =>
      buildPlanComparison(
        data.debts,
        { strategy: data.settings.strategy, extraMonthly: data.settings.extraMonthly },
        today,
      ),
    [data.debts, data.settings.strategy, data.settings.extraMonthly, today],
  )

  if (data.debts.length === 0) {
    return (
      <section className="screen" aria-labelledby="summary-title">
        <header className="screen__header">
          <h1 id="summary-title">Hola 👋</h1>
        </header>
        <div className="card hero">
          <p className="hero__label">Empecemos</p>
          <p>
            Anota tus deudas y la app te dice a cuál abonar primero, cuándo terminas de pagar y te recuerda cada
            vencimiento.
          </p>
          <button
            type="button"
            className="button button--block"
            onClick={() => {
              onNavigate('deudas', { debtsIntent: 'import' })
            }}
          >
            Importar mi informe de deudas (CMF)
          </button>
          <button
            type="button"
            className="button button--block button--secondary"
            onClick={() => {
              onNavigate('deudas', { debtsIntent: 'create' })
            }}
          >
            <Icon name="plus" /> Agregar una deuda a mano
          </button>
        </div>
        <p className="disclaimer">Tus datos se guardan solo en este teléfono.</p>
      </section>
    )
  }

  const totalBalance = sumPesos(activeDebts.map((debt) => debt.balance))
  const totalOriginal = sumPesos(data.debts.map((debt) => debt.originalBalance))
  const progress = payoffProgress(data.debts)
  const upcoming = activeDebts
    .map((debt) => ({ debt, due: nextDueDate(today, debt.dueDay) }))
    .sort((a, b) => compareDates(a.due, b.due))
    .slice(0, UPCOMING_LIMIT)
  const focusId = plan.chosen.priority[0]
  const focus = focusId ? data.debts.find((debt) => debt.id === focusId) : undefined
  const trapped = activeDebts.filter((debt) => !paymentCoversInterest(debt))
  const lastBackup = data.settings.lastBackupAt ? new Date(data.settings.lastBackupAt) : null
  const needsBackup =
    lastBackup === null || (Date.UTC(today.year, today.month - 1, today.day) - lastBackup.getTime()) / 86_400_000 > BACKUP_REMINDER_DAYS

  return (
    <section className="screen" aria-labelledby="summary-title">
      <header className="screen__header">
        <h1 id="summary-title">Resumen</h1>
      </header>

      {activeDebts.length === 0 ? (
        <div className="card hero">
          <p className="hero__label">¡Lo lograste!</p>
          <p className="hero__value">Sin deudas 🎉</p>
          <p className="muted">Pagaste {formatPesos(totalOriginal)} en total.</p>
        </div>
      ) : (
        <div className="card hero">
          <p className="hero__label">Deuda total</p>
          <p className="hero__value">{formatPesos(totalBalance)}</p>
          <progress className="progress" max={1} value={progress} aria-label="Avance total de pago" />
          <p className="muted">
            Llevas pagado el {Math.round(progress * 100)}% de lo que debías al registrar tus deudas.
          </p>
        </div>
      )}

      {activeDebts.length > 0 && (
        <button
          type="button"
          className="card card--link"
          onClick={() => {
            onNavigate('plan')
          }}
        >
          {plan.chosen.status === 'paid-off' && plan.debtFreeMonth ? (
            <>
              <span className="card__eyebrow">Libre de deudas en</span>
              <span className="card__big">{capitalizeFirst(formatMonthYear(plan.debtFreeMonth))}</span>
              <span className="muted">
                {formatDuration(plan.chosen.months)} con {STRATEGY_LABELS[data.settings.strategy].toLowerCase()}
                {data.settings.extraMonthly > 0 && ` y ${formatPesos(data.settings.extraMonthly)} de abono extra`}
              </span>
              {focus && (
                <span className="focus">
                  Este mes, el abono extra va a: <strong>{focus.name}</strong>
                </span>
              )}
            </>
          ) : (
            <span className="notice notice--warning">
              <Icon name="alert" /> Con lo que pagas hoy, tus deudas no terminan de bajar. Revisa el plan.
            </span>
          )}
        </button>
      )}

      {trapped.length > 0 && (
        <p className="notice notice--warning">
          {trapped.length === 1 ? 'Una deuda tiene' : `${String(trapped.length)} deudas tienen`} una cuota que no cubre los
          intereses: {trapped.map((debt) => debt.name).join(', ')}.
        </p>
      )}

      {upcoming.length > 0 && (
        <div className="card">
          <div className="card__header">
            <h2>Próximos vencimientos</h2>
            <Icon name="calendar" />
          </div>
          <ul className="rows">
            {upcoming.map(({ debt, due }) => {
              const days = daysBetween(today, due)
              return (
                <li key={debt.id} className={days <= 3 ? 'row row--urgent' : 'row'}>
                  <span>
                    <strong>{debt.name}</strong>
                    <span className="muted">
                      {' '}
                      · {formatShortDate(due)} · {days === 0 ? 'hoy' : `en ${String(days)} ${days === 1 ? 'día' : 'días'}`}
                    </span>
                  </span>
                  <span>{formatPesos(Math.min(debt.minimumPayment, debt.balance))}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {needsBackup && (
        <button
          type="button"
          className="notice notice--info notice--button"
          onClick={() => {
            onNavigate('ajustes')
          }}
        >
          {lastBackup === null
            ? 'Aún no tienes un respaldo. Créalo en Ajustes para no perder tus datos.'
            : 'Hace más de un mes que no respaldas tus datos. Toca para hacerlo.'}
        </button>
      )}
    </section>
  )
}
