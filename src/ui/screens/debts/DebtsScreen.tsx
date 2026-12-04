import { useMemo, useState } from 'react'
import { daysBetween, nextDueDate, parseIsoDate } from '../../../domain/dates'
import { monthlyInterest, paymentCoversInterest, payoffProgress, type Debt } from '../../../domain/debt'
import type { Payment } from '../../../domain/payment'
import { formatPercent, formatPesos, formatShortDate } from '../../../shared/format'
import { useApp } from '../../AppContext'
import { Icon } from '../../components/icons'
import { ConfirmSheet, Sheet } from '../../components/Sheet'
import { DEBT_KIND_LABELS } from '../../labels'
import { useRunner } from '../../useRunner'
import { BalanceForm, DebtForm, PaymentForm } from './DebtForms'
import { ImportCmf } from './ImportCmf'

/** Acción con la que se abre la pantalla (desde el Resumen). */
export type DebtsIntent = 'create' | 'import'

type Panel =
  | { readonly kind: 'none' }
  | { readonly kind: 'create' }
  | { readonly kind: 'import' }
  | { readonly kind: 'detail' | 'edit' | 'pay' | 'balance' | 'delete'; readonly debtId: string }
  | { readonly kind: 'delete-payment'; readonly debtId: string; readonly paymentId: string }

interface DebtsScreenProps {
  /** Abre directo el formulario de nueva deuda o la importación. */
  readonly startWith: DebtsIntent | null
}

export function DebtsScreen({ startWith }: DebtsScreenProps) {
  const { container, data } = useApp()
  const run = useRunner()
  const [panel, setPanel] = useState<Panel>(startWith ? { kind: startWith } : { kind: 'none' })

  const debts = useMemo(
    () =>
      [...data.debts].sort(
        (a, b) => Number(a.balance === 0) - Number(b.balance === 0) || b.balance - a.balance || a.name.localeCompare(b.name),
      ),
    [data.debts],
  )
  const selected = 'debtId' in panel ? data.debts.find((debt) => debt.id === panel.debtId) : undefined
  const close = (): void => {
    setPanel({ kind: 'none' })
  }
  const backToDetail = (): void => {
    setPanel(selected ? { kind: 'detail', debtId: selected.id } : { kind: 'none' })
  }

  return (
    <section className="screen" aria-labelledby="debts-title">
      <header className="screen__header">
        <h1 id="debts-title">Mis deudas</h1>
        <div className="screen__actions">
          <button
            type="button"
            className="button button--small button--secondary"
            onClick={() => {
              setPanel({ kind: 'import' })
            }}
          >
            Importar
          </button>
          <button
            type="button"
            className="button button--small"
            onClick={() => {
              setPanel({ kind: 'create' })
            }}
          >
            <Icon name="plus" /> Agregar
          </button>
        </div>
      </header>

      {debts.length === 0 ? (
        <div className="card empty">
          <p>Todavía no registras deudas.</p>
          <p className="muted">
            Importa tu informe de deudas de la CMF o agrégalas a mano. Para el plan necesitas el saldo, la cuota, la tasa
            mensual y el día de vencimiento.
          </p>
        </div>
      ) : (
        <ul className="list">
          {debts.map((debt) => (
            <li key={debt.id}>
              <DebtCard
                debt={debt}
                onOpen={() => {
                  setPanel({ kind: 'detail', debtId: debt.id })
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <Sheet open={panel.kind === 'create'} title="Nueva deuda" onClose={close}>
        <DebtForm onDone={close} />
      </Sheet>

      <Sheet open={panel.kind === 'import'} title="Importar informe de la CMF" onClose={close}>
        <ImportCmf onDone={close} />
      </Sheet>

      {selected && (
        <>
          <Sheet open={panel.kind === 'detail'} title={selected.name} onClose={close}>
            <DebtDetail
              debt={selected}
              payments={data.payments.filter((payment) => payment.debtId === selected.id)}
              onAction={(kind) => {
                setPanel({ kind, debtId: selected.id })
              }}
              onDeletePayment={(paymentId) => {
                setPanel({ kind: 'delete-payment', debtId: selected.id, paymentId })
              }}
            />
          </Sheet>
          <Sheet open={panel.kind === 'edit'} title="Editar deuda" onClose={backToDetail}>
            <DebtForm debt={selected} onDone={backToDetail} />
          </Sheet>
          <Sheet open={panel.kind === 'pay'} title="Registrar pago" onClose={backToDetail}>
            <PaymentForm debt={selected} onDone={backToDetail} />
          </Sheet>
          <Sheet open={panel.kind === 'balance'} title="Actualizar saldo" onClose={backToDetail}>
            <BalanceForm debt={selected} onDone={backToDetail} />
          </Sheet>
          <ConfirmSheet
            open={panel.kind === 'delete'}
            title="Eliminar deuda"
            message={`Se borrará "${selected.name}" y todos sus pagos registrados. No se puede deshacer.`}
            confirmLabel="Eliminar"
            destructive
            onClose={backToDetail}
            onConfirm={() => {
              void run(() => container.debts.remove(selected.id), 'Deuda eliminada.').then((result) => {
                if (result.ok) close()
              })
            }}
          />
          <ConfirmSheet
            open={panel.kind === 'delete-payment'}
            title="Borrar pago"
            message="El monto de este pago se devolverá al saldo de la deuda."
            confirmLabel="Borrar pago"
            destructive
            onClose={backToDetail}
            onConfirm={() => {
              if (panel.kind !== 'delete-payment') return
              void run(() => container.payments.remove(panel.paymentId), 'Pago borrado.').then(backToDetail)
            }}
          />
        </>
      )}
    </section>
  )
}

function DebtCard({ debt, onOpen }: { readonly debt: Debt; readonly onOpen: () => void }) {
  const paidOff = debt.balance === 0
  return (
    <button type="button" className={paidOff ? 'card debt-card debt-card--paid' : 'card debt-card'} onClick={onOpen}>
      <span className="debt-card__top">
        <span className="debt-card__name">{debt.name}</span>
        <span className="debt-card__balance">{paidOff ? '¡Pagada!' : formatPesos(debt.balance)}</span>
      </span>
      <span className="debt-card__meta">
        {DEBT_KIND_LABELS[debt.kind]} · {formatPercent(debt.monthlyRate)} mensual · cuota {formatPesos(debt.minimumPayment)} ·
        vence el {debt.dueDay}
      </span>
      {!paidOff && <progress className="progress" max={1} value={payoffProgress([debt])} aria-label="Avance de pago" />}
      {!paymentCoversInterest(debt) && (
        <span className="badge badge--warning">
          <Icon name="alert" /> La cuota no cubre los intereses
        </span>
      )}
    </button>
  )
}

interface DebtDetailProps {
  readonly debt: Debt
  readonly payments: readonly Payment[]
  readonly onAction: (kind: 'edit' | 'pay' | 'balance' | 'delete') => void
  readonly onDeletePayment: (paymentId: string) => void
}

function DebtDetail({ debt, payments, onAction, onDeletePayment }: DebtDetailProps) {
  const { today } = useApp()
  const paidOff = debt.balance === 0
  const due = nextDueDate(today, debt.dueDay)
  const daysLeft = daysBetween(today, due)
  const sortedPayments = [...payments].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const paidSoFar = Math.max(0, debt.originalBalance - debt.balance)

  return (
    <div className="detail">
      <dl className="stats">
        <div>
          <dt>Saldo</dt>
          <dd>{formatPesos(debt.balance)}</dd>
        </div>
        <div>
          <dt>Pagado desde que la registraste</dt>
          <dd>{formatPesos(paidSoFar)}</dd>
        </div>
        <div>
          <dt>Cuota</dt>
          <dd>{formatPesos(debt.minimumPayment)}</dd>
        </div>
        <div>
          <dt>Tasa mensual</dt>
          <dd>{formatPercent(debt.monthlyRate)}</dd>
        </div>
        <div>
          <dt>Interés estimado este mes</dt>
          <dd>{formatPesos(monthlyInterest(debt))}</dd>
        </div>
        {!paidOff && (
          <div>
            <dt>Próximo vencimiento</dt>
            <dd>
              {formatShortDate(due)} ({daysLeft === 0 ? 'hoy' : `en ${String(daysLeft)} ${daysLeft === 1 ? 'día' : 'días'}`})
            </dd>
          </div>
        )}
        {debt.remainingInstallments !== null && (
          <div>
            <dt>Cuotas que faltan</dt>
            <dd>{debt.remainingInstallments}</dd>
          </div>
        )}
      </dl>

      {!paymentCoversInterest(debt) && (
        <p className="notice notice--warning">
          Con esta cuota la deuda no baja: el interés del mes ({formatPesos(monthlyInterest(debt))}) es igual o mayor que
          lo que pagas. Conviene abonar más o renegociarla.
        </p>
      )}

      <div className="actions actions--grid">
        {!paidOff && (
          <button
            type="button"
            className="button"
            onClick={() => {
              onAction('pay')
            }}
          >
            Registrar pago
          </button>
        )}
        <button
          type="button"
          className="button button--secondary"
          onClick={() => {
            onAction('balance')
          }}
        >
          Actualizar saldo
        </button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => {
            onAction('edit')
          }}
        >
          Editar
        </button>
        <button
          type="button"
          className="button button--ghost-danger"
          onClick={() => {
            onAction('delete')
          }}
        >
          Eliminar
        </button>
      </div>

      <h3>Pagos registrados</h3>
      {sortedPayments.length === 0 ? (
        <p className="muted">Aún no registras pagos de esta deuda.</p>
      ) : (
        <ul className="rows">
          {sortedPayments.map((payment) => (
            <li key={payment.id} className="row">
              <span>
                <strong>{formatPesos(payment.amount)}</strong>
                <span className="muted">
                  {' '}
                  · {formatShortDate(parseIsoDate(payment.date))}
                  {payment.note && ` · ${payment.note}`}
                </span>
              </span>
              <button
                type="button"
                className="link-button link-button--danger"
                onClick={() => {
                  onDeletePayment(payment.id)
                }}
              >
                Borrar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
