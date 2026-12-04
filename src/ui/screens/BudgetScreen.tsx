import { useMemo, useState, type SubmitEvent } from 'react'
import { BUDGET_ITEM_TYPES, summarizeBudget, type BudgetItem, type BudgetItemType } from '../../domain/budget'
import { formatInteger, formatPesos } from '../../shared/format'
import { useApp } from '../AppContext'
import { MoneyField, Segmented, TextField } from '../components/fields'
import { Icon } from '../components/icons'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { parseMoneyInput } from '../input'
import { BUDGET_TYPE_LABELS } from '../labels'
import { useRunner } from '../useRunner'

type Panel =
  | { readonly kind: 'none' }
  | { readonly kind: 'create'; readonly type: BudgetItemType }
  | { readonly kind: 'edit' | 'delete'; readonly itemId: string }

export function BudgetScreen() {
  const { container, data } = useApp()
  const run = useRunner()
  const [panel, setPanel] = useState<Panel>({ kind: 'none' })
  const summary = useMemo(() => summarizeBudget(data.budgetItems, data.debts), [data.budgetItems, data.debts])
  const selected = 'itemId' in panel ? data.budgetItems.find((item) => item.id === panel.itemId) : undefined
  const close = (): void => {
    setPanel({ kind: 'none' })
  }

  const byType = (type: BudgetItemType): BudgetItem[] =>
    data.budgetItems.filter((item) => item.type === type).sort((a, b) => b.amount - a.amount)

  return (
    <section className="screen" aria-labelledby="budget-title">
      <header className="screen__header">
        <h1 id="budget-title">Presupuesto mensual</h1>
      </header>

      <div className="card">
        <dl className="stats stats--rows">
          <div>
            <dt>Ingresos</dt>
            <dd>{formatPesos(summary.totalIncome)}</dd>
          </div>
          <div>
            <dt>Gastos fijos</dt>
            <dd>− {formatPesos(summary.totalExpenses)}</dd>
          </div>
          <div>
            <dt>Cuotas de deudas</dt>
            <dd>− {formatPesos(summary.totalMinimumPayments)}</dd>
          </div>
          <div className={summary.available < 0 ? 'stats__total stats__total--negative' : 'stats__total'}>
            <dt>{summary.available < 0 ? 'Te falta cada mes' : 'Te sobra cada mes'}</dt>
            <dd>{formatPesos(Math.abs(summary.available))}</dd>
          </div>
        </dl>
        {summary.available < 0 && (
          <p className="notice notice--warning">
            Tus gastos y cuotas superan tus ingresos. Revisa qué gasto puedes bajar o si alguna deuda se puede renegociar.
          </p>
        )}
        {summary.suggestedExtra > 0 && data.debts.some((debt) => debt.balance > 0) && (
          <button
            type="button"
            className="button button--block"
            disabled={summary.suggestedExtra === data.settings.extraMonthly}
            onClick={() => {
              void run(
                () => container.plan.savePreferences({ strategy: data.settings.strategy, extraMonthly: summary.suggestedExtra }),
                `Listo: tu plan usa ${formatPesos(summary.suggestedExtra)} de abono extra.`,
              )
            }}
          >
            {summary.suggestedExtra === data.settings.extraMonthly
              ? 'Tu plan ya usa este monto como abono extra'
              : `Usar ${formatPesos(summary.suggestedExtra)} como abono extra`}
          </button>
        )}
      </div>

      {BUDGET_ITEM_TYPES.map((type) => (
        <div className="card" key={type}>
          <div className="card__header">
            <h2>{type === 'ingreso' ? 'Ingresos' : 'Gastos fijos'}</h2>
            <button
              type="button"
              className="button button--small button--secondary"
              onClick={() => {
                setPanel({ kind: 'create', type })
              }}
            >
              <Icon name="plus" /> Agregar
            </button>
          </div>
          {byType(type).length === 0 ? (
            <p className="muted">
              {type === 'ingreso' ? 'Ej.: sueldo líquido, bonos fijos.' : 'Ej.: arriendo, cuentas básicas, transporte, comida.'}
            </p>
          ) : (
            <ul className="rows">
              {byType(type).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="row row--button"
                    onClick={() => {
                      setPanel({ kind: 'edit', itemId: item.id })
                    }}
                  >
                    <span>{item.name}</span>
                    <strong>{formatPesos(item.amount)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <p className="disclaimer">Las cuotas de tus deudas se suman solas desde "Mis deudas"; no las agregues como gasto.</p>

      <Sheet open={panel.kind === 'create'} title={`Nuevo ${panel.kind === 'create' ? BUDGET_TYPE_LABELS[panel.type].toLowerCase() : ''}`} onClose={close}>
        {panel.kind === 'create' && <BudgetItemForm initialType={panel.type} onDone={close} />}
      </Sheet>
      {selected && (
        <>
          <Sheet open={panel.kind === 'edit'} title="Editar" onClose={close}>
            <BudgetItemForm
              item={selected}
              initialType={selected.type}
              onDone={close}
              onDelete={() => {
                setPanel({ kind: 'delete', itemId: selected.id })
              }}
            />
          </Sheet>
          <ConfirmSheet
            open={panel.kind === 'delete'}
            title="Eliminar"
            message={`Se eliminará "${selected.name}" del presupuesto.`}
            confirmLabel="Eliminar"
            destructive
            onClose={close}
            onConfirm={() => {
              void run(() => container.budget.remove(selected.id), 'Eliminado.').then(close)
            }}
          />
        </>
      )}
    </section>
  )
}

interface BudgetItemFormProps {
  readonly item?: BudgetItem
  readonly initialType: BudgetItemType
  readonly onDone: () => void
  readonly onDelete?: () => void
}

function BudgetItemForm({ item, initialType, onDone, onDelete }: BudgetItemFormProps) {
  const { container } = useApp()
  const run = useRunner()
  const [type, setType] = useState<BudgetItemType>(initialType)
  const [name, setName] = useState(item?.name ?? '')
  const [amount, setAmount] = useState(item ? formatInteger(item.amount) : '')
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const input = { type, name, amount: parseMoneyInput(amount) }
    const result = item
      ? await run(() => container.budget.update(item.id, input), 'Guardado.')
      : await run(() => container.budget.create(input), 'Agregado.')
    setBusy(false)
    if (result.ok) onDone()
    else setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate>
      <Segmented
        label="Tipo"
        value={type}
        options={BUDGET_ITEM_TYPES.map((value) => ({ value, label: BUDGET_TYPE_LABELS[value] }))}
        onChange={setType}
      />
      <TextField
        label="Nombre"
        value={name}
        onChange={setName}
        maxLength={60}
        placeholder={type === 'ingreso' ? 'Ej.: Sueldo' : 'Ej.: Arriendo'}
        error={errors.name}
      />
      <MoneyField label="Monto mensual" value={amount} onChange={setAmount} error={errors.amount} />
      <div className="actions">
        {onDelete ? (
          <button type="button" className="button button--ghost-danger" onClick={onDelete}>
            Eliminar
          </button>
        ) : (
          <button type="button" className="button button--secondary" onClick={onDone}>
            Cancelar
          </button>
        )}
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
