import { useMemo, useState, type SubmitEvent } from 'react'
import { summarizeBudget } from '../../domain/budget'
import { addMonths } from '../../domain/dates'
import { PAYOFF_STRATEGIES, type PayoffStrategy, type SimulationResult } from '../../domain/payoff/simulate'
import { buildPlanComparison } from '../../application/services/planService'
import { capitalizeFirst, formatDuration, formatInteger, formatMonthYear, formatPesos } from '../../shared/format'
import { useApp } from '../AppContext'
import { BalanceChart } from '../components/BalanceChart'
import { MoneyField, Segmented } from '../components/fields'
import { parseMoneyInput } from '../input'
import { STRATEGY_DESCRIPTIONS, STRATEGY_LABELS } from '../labels'
import { useRunner } from '../useRunner'

const STRATEGY_OPTIONS = PAYOFF_STRATEGIES.map((strategy) => ({ value: strategy, label: STRATEGY_LABELS[strategy] }))

export function PlanScreen() {
  const { container, data, today } = useApp()
  const run = useRunner()
  const { settings } = data
  const [extra, setExtra] = useState(formatInteger(settings.extraMonthly))
  const [extraError, setExtraError] = useState<string | undefined>(undefined)

  const plan = useMemo(
    () => buildPlanComparison(data.debts, { strategy: settings.strategy, extraMonthly: settings.extraMonthly }, today),
    [data.debts, settings.strategy, settings.extraMonthly, today],
  )
  const budget = useMemo(() => summarizeBudget(data.budgetItems, data.debts), [data.budgetItems, data.debts])
  const activeDebts = data.debts.filter((debt) => debt.balance > 0)
  const nameOf = (id: string): string => data.debts.find((debt) => debt.id === id)?.name ?? 'Deuda'

  const savePreferences = async (strategy: PayoffStrategy, extraMonthly: number): Promise<void> => {
    const result = await run(() => container.plan.savePreferences({ strategy, extraMonthly }))
    setExtraError(result.ok ? undefined : result.fieldErrors.extraMonthly)
  }

  const submitExtra = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    await savePreferences(settings.strategy, extra.trim() === '' ? 0 : parseMoneyInput(extra))
  }

  if (activeDebts.length === 0) {
    return (
      <section className="screen" aria-labelledby="plan-title">
        <header className="screen__header">
          <h1 id="plan-title">Plan de pago</h1>
        </header>
        <div className="card empty">
          <p>{data.debts.length === 0 ? 'Agrega tus deudas para armar el plan.' : '¡No tienes deudas pendientes! 🎉'}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="screen" aria-labelledby="plan-title">
      <header className="screen__header">
        <h1 id="plan-title">Plan de pago</h1>
      </header>

      <div className="card">
        <Segmented
          label="Estrategia"
          value={settings.strategy}
          options={STRATEGY_OPTIONS}
          onChange={(strategy) => {
            void savePreferences(strategy, settings.extraMonthly)
          }}
        />
        <p className="muted">{STRATEGY_DESCRIPTIONS[settings.strategy]}</p>
        <form onSubmit={submitExtra} className="inline-form" noValidate>
          <MoneyField
            label="Abono extra cada mes (además de las cuotas)"
            value={extra}
            onChange={setExtra}
            error={extraError}
          />
          <button type="submit" className="button button--small">
            Aplicar
          </button>
        </form>
        {budget.suggestedExtra > 0 && budget.suggestedExtra !== settings.extraMonthly && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setExtra(formatInteger(budget.suggestedExtra))
              void savePreferences(settings.strategy, budget.suggestedExtra)
            }}
          >
            Usar lo que te sobra según tu presupuesto: {formatPesos(budget.suggestedExtra)}
          </button>
        )}
      </div>

      <PlanHeadline result={plan.chosen} debtFreeLabel={plan.debtFreeMonth ? capitalizeFirst(formatMonthYear(plan.debtFreeMonth)) : null} />

      {plan.interestSaved !== null && plan.monthsSaved !== null && plan.interestSaved > 0 && (
        <p className="notice notice--success">
          Frente a pagar solo las cuotas mínimas, ahorras {formatPesos(plan.interestSaved)} en intereses
          {plan.monthsSaved > 0 && ` y terminas ${formatDuration(plan.monthsSaved)} antes`}.
        </p>
      )}

      <div className="card">
        <h2>Comparación</h2>
        <table className="compare">
          <thead>
            <tr>
              <th scope="col">Escenario</th>
              <th scope="col">Terminas</th>
              <th scope="col">Intereses</th>
            </tr>
          </thead>
          <tbody>
            {[
              { label: STRATEGY_LABELS.avalanche, result: plan.avalanche },
              { label: STRATEGY_LABELS.snowball, result: plan.snowball },
              { label: 'Solo mínimos', result: plan.minimum },
            ].map(({ label, result }) => (
              <tr key={label} className={result === plan.chosen ? 'compare__chosen' : undefined}>
                <th scope="row">{label}</th>
                <td>{result.status === 'paid-off' ? formatMonthYear(addMonths(plan.startMonth, result.months)) : 'No termina'}</td>
                <td>{result.status === 'paid-off' ? formatPesos(result.totalInterest) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <BalanceChart
          startMonth={plan.startMonth}
          description="Gráfico de cómo baja la deuda total mes a mes en cada escenario."
          series={[
            { id: 'chosen', label: `${STRATEGY_LABELS[settings.strategy]} (tu plan)`, tone: 'primary', points: plan.chosen.timeline },
            { id: 'minimum', label: 'Solo mínimos', tone: 'muted', points: plan.minimum.timeline },
          ]}
        />
      </div>

      {plan.chosen.status === 'paid-off' && (
        <div className="card">
          <h2>Orden de pago</h2>
          <p className="muted">
            Cada mes paga todas las cuotas y pon el abono extra en la primera deuda de la lista. Cuando la termines, su
            cuota pasa a la siguiente.
          </p>
          <ol className="order">
            {plan.chosen.priority.map((debtId) => {
              const payoff = plan.chosen.debts.find((item) => item.debtId === debtId)
              return (
                <li key={debtId}>
                  <strong>{nameOf(debtId)}</strong>
                  {payoff?.payoffMonth ? (
                    <span className="muted"> · se termina en {formatMonthYear(addMonths(plan.startMonth, payoff.payoffMonth))}</span>
                  ) : null}
                </li>
              )
            })}
          </ol>
        </div>
      )}

      <p className="disclaimer">
        Es una estimación: supone que no agregas deuda nueva y que las tasas no cambian. Actualiza los saldos cada mes
        para mantenerla al día. No es asesoría financiera.
      </p>
    </section>
  )
}

function PlanHeadline({ result, debtFreeLabel }: { readonly result: SimulationResult; readonly debtFreeLabel: string | null }) {
  if (result.status === 'paid-off' && debtFreeLabel) {
    return (
      <div className="card hero">
        <p className="hero__label">Quedas libre de deudas en</p>
        <p className="hero__value">{debtFreeLabel}</p>
        <p className="muted">
          {formatDuration(result.months)} pagando {formatPesos(result.monthlyCommitment)} al mes · intereses totales{' '}
          {formatPesos(result.totalInterest)}
        </p>
      </div>
    )
  }
  if (result.status === 'payment-below-interest') {
    return (
      <p className="notice notice--warning" role="alert">
        Con lo que pagas al mes no alcanzas a cubrir los intereses, así que la deuda nunca baja. Aumenta el abono extra o
        revisa las deudas marcadas en "Mis deudas".
      </p>
    )
  }
  return (
    <p className="notice notice--warning" role="alert">
      Con estos montos tardarías más de 50 años. Prueba aumentando el abono extra.
    </p>
  )
}
