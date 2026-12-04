import { useState, type SubmitEvent } from 'react'
import { toIsoDate } from '../../../domain/dates'
import { DEBT_KINDS, type Debt, type DebtKind } from '../../../domain/debt'
import { DomainError } from '../../../domain/errors'
import { impliedMonthlyRate } from '../../../domain/payoff/impliedRate'
import { formatInteger, formatPercent, formatPesos } from '../../../shared/format'
import { useApp } from '../../AppContext'
import { MoneyField, SelectField, TextField } from '../../components/fields'
import {
  parseInteger,
  parseMoneyInput,
  parseOptionalInteger,
  parsePercentInput,
  percentToInput,
} from '../../input'
import { DEBT_KIND_LABELS } from '../../labels'
import { useRunner } from '../../useRunner'

const KIND_OPTIONS = DEBT_KINDS.map((kind) => ({ value: kind, label: DEBT_KIND_LABELS[kind] }))

interface FormActionsProps {
  readonly busy: boolean
  readonly submitLabel: string
  readonly onCancel: () => void
}

function FormActions({ busy, submitLabel, onCancel }: FormActionsProps) {
  return (
    <div className="actions">
      <button type="button" className="button button--secondary" onClick={onCancel}>
        Cancelar
      </button>
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Guardando…' : submitLabel}
      </button>
    </div>
  )
}

interface DebtFormProps {
  /** Si viene, se edita esa deuda; si no, se crea una nueva. */
  readonly debt?: Debt
  readonly onDone: () => void
}

export function DebtForm({ debt, onDone }: DebtFormProps) {
  const { container } = useApp()
  const run = useRunner()
  const [name, setName] = useState(debt?.name ?? '')
  const [kind, setKind] = useState<DebtKind>(debt?.kind ?? 'tarjeta')
  const [balance, setBalance] = useState(debt ? formatInteger(debt.balance) : '')
  const [rate, setRate] = useState(debt ? percentToInput(debt.monthlyRate) : '')
  const [payment, setPayment] = useState(debt ? formatInteger(debt.minimumPayment) : '')
  const [dueDay, setDueDay] = useState(debt ? String(debt.dueDay) : '')
  const [installments, setInstallments] = useState(
    debt?.remainingInstallments ? String(debt.remainingInstallments) : '',
  )
  const [rateHint, setRateHint] = useState<string | undefined>(undefined)
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)

  const calculateRate = (): void => {
    const currentBalance = debt ? debt.balance : parseMoneyInput(balance)
    const installment = parseMoneyInput(payment)
    const remaining = parseOptionalInteger(installments)
    if (Number.isNaN(currentBalance) || Number.isNaN(installment) || remaining === null || Number.isNaN(remaining)) {
      setRateHint('Para calcularla, completa el saldo, la cuota y las cuotas restantes.')
      return
    }
    try {
      const estimated = impliedMonthlyRate(currentBalance, installment, remaining)
      if (estimated === null) {
        setRateHint('Con esos datos no sale una tasa razonable. Revisa que el saldo sea lo que debes hoy, no la suma de las cuotas.')
        return
      }
      setRate(percentToInput(estimated))
      setRateHint(`Tasa estimada: ${formatPercent(estimated)} mensual.`)
    } catch (error) {
      setRateHint(error instanceof DomainError ? error.message : 'No se pudo calcular la tasa.')
    }
  }

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const common = {
      name,
      kind,
      monthlyRate: parsePercentInput(rate),
      minimumPayment: parseMoneyInput(payment),
      dueDay: parseInteger(dueDay),
      remainingInstallments: parseOptionalInteger(installments),
    }
    const result = debt
      ? await run(() => container.debts.update(debt.id, common), 'Deuda actualizada.')
      : await run(() => container.debts.create({ ...common, balance: parseMoneyInput(balance) }), 'Deuda agregada.')
    setBusy(false)
    if (result.ok) onDone()
    else setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate>
      <TextField
        label="Nombre"
        value={name}
        onChange={setName}
        placeholder="Ej.: Tarjeta Banco Estado"
        maxLength={60}
        error={errors.name}
      />
      <SelectField label="Tipo" value={kind} options={KIND_OPTIONS} onChange={setKind} error={errors.kind} />
      {!debt && (
        <MoneyField
          label="Saldo que debes hoy"
          value={balance}
          onChange={setBalance}
          hint="Lo que aparece como deuda total o monto para prepago, no la suma de las cuotas."
          error={errors.balance}
        />
      )}
      <MoneyField
        label="Cuota o pago mínimo mensual"
        value={payment}
        onChange={setPayment}
        error={errors.minimumPayment}
      />
      <TextField
        label="Tasa de interés mensual"
        value={rate}
        onChange={setRate}
        inputMode="decimal"
        placeholder="Ej.: 2,5"
        suffix="%"
        hint={rateHint ?? 'Sale en tu estado de cuenta o contrato como "tasa de interés mensual".'}
        error={errors.monthlyRate}
      />
      <TextField
        label="Cuotas que faltan (opcional)"
        value={installments}
        onChange={setInstallments}
        inputMode="numeric"
        placeholder="Ej.: 18"
        error={errors.remainingInstallments}
      />
      <button type="button" className="link-button" onClick={calculateRate}>
        ¿No sabes la tasa? Calcúlala con la cuota y las cuotas que faltan
      </button>
      <TextField
        label="Día de vencimiento"
        value={dueDay}
        onChange={setDueDay}
        inputMode="numeric"
        placeholder="Ej.: 5"
        maxLength={2}
        hint="Día del mes en que vence el pago (1 a 31)."
        error={errors.dueDay}
      />
      <FormActions busy={busy} submitLabel={debt ? 'Guardar cambios' : 'Agregar deuda'} onCancel={onDone} />
    </form>
  )
}

interface PaymentFormProps {
  readonly debt: Debt
  readonly onDone: () => void
}

export function PaymentForm({ debt, onDone }: PaymentFormProps) {
  const { container, today } = useApp()
  const run = useRunner()
  const [amount, setAmount] = useState(formatInteger(Math.min(debt.minimumPayment, debt.balance)))
  const [date, setDate] = useState(toIsoDate(today))
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const result = await run(
      () => container.payments.register({ debtId: debt.id, amount: parseMoneyInput(amount), date, note }),
      'Pago registrado. ¡Un paso más cerca!',
    )
    setBusy(false)
    if (result.ok) onDone()
    else setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="muted">Saldo actual: {formatPesos(debt.balance)}</p>
      <MoneyField label="Monto pagado" value={amount} onChange={setAmount} error={errors.amount} />
      <TextField label="Fecha" type="date" value={date} onChange={setDate} error={errors.date} />
      <TextField label="Nota (opcional)" value={note} onChange={setNote} maxLength={120} error={errors.note} />
      <FormActions busy={busy} submitLabel="Registrar pago" onCancel={onDone} />
    </form>
  )
}

export function BalanceForm({ debt, onDone }: PaymentFormProps) {
  const { container } = useApp()
  const run = useRunner()
  const [balance, setBalance] = useState(formatInteger(debt.balance))
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const result = await run(
      () => container.debts.updateBalance(debt.id, { balance: parseMoneyInput(balance) }),
      'Saldo actualizado.',
    )
    setBusy(false)
    if (result.ok) onDone()
    else setErrors(result.fieldErrors)
  }

  return (
    <form onSubmit={submit} noValidate>
      <MoneyField
        label="Saldo según tu último estado de cuenta"
        value={balance}
        onChange={setBalance}
        hint="Incluye intereses y compras nuevas. Actualízalo cada mes para que el plan sea exacto."
        error={errors.balance}
      />
      <FormActions busy={busy} submitLabel="Actualizar saldo" onCancel={onDone} />
    </form>
  )
}
