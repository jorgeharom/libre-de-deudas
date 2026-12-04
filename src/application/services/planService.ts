import { addMonths, type CalendarDate, type YearMonth } from '../../domain/dates'
import type { Debt } from '../../domain/debt'
import type { Pesos } from '../../domain/money'
import { simulatePayoff, type PayoffDebt, type SimulationResult } from '../../domain/payoff/simulate'
import type { SettingsRepository } from '../ports'
import { parseInput, planPreferencesSchema } from '../schemas'
import type { PlanPreferences } from '../settings'

export interface PlanComparison {
  readonly preferences: PlanPreferences
  /** Resultado de la estrategia elegida. */
  readonly chosen: SimulationResult
  readonly avalanche: SimulationResult
  readonly snowball: SimulationResult
  /** Escenario de referencia: pagar solo las cuotas mínimas. */
  readonly minimum: SimulationResult
  /** Intereses que se ahorran con el plan elegido frente a pagar solo mínimos. */
  readonly interestSaved: Pesos | null
  readonly monthsSaved: number | null
  /** Mes en que se termina de pagar todo con el plan elegido. */
  readonly debtFreeMonth: YearMonth | null
  /** Mes 0 de la simulación (el mes actual). */
  readonly startMonth: YearMonth
}

/** Compara las estrategias para las deudas actuales. Función pura. */
export function buildPlanComparison(
  debts: readonly Debt[],
  preferences: PlanPreferences,
  today: CalendarDate,
): PlanComparison {
  const payoffDebts: PayoffDebt[] = debts.map(({ id, balance, monthlyRate, minimumPayment }) => ({
    id,
    balance,
    monthlyRate,
    minimumPayment,
  }))
  const extraMonthly = preferences.extraMonthly
  const avalanche = simulatePayoff(payoffDebts, { mode: 'avalanche', extraMonthly })
  const snowball = simulatePayoff(payoffDebts, { mode: 'snowball', extraMonthly })
  const minimum = simulatePayoff(payoffDebts, { mode: 'minimum', extraMonthly: 0 })
  const chosen = preferences.strategy === 'avalanche' ? avalanche : snowball
  const startMonth: YearMonth = { year: today.year, month: today.month }

  const bothFinish = chosen.status === 'paid-off' && minimum.status === 'paid-off'
  return {
    preferences,
    chosen,
    avalanche,
    snowball,
    minimum,
    interestSaved: bothFinish ? Math.max(0, minimum.totalInterest - chosen.totalInterest) : null,
    monthsSaved: bothFinish ? Math.max(0, minimum.months - chosen.months) : null,
    debtFreeMonth: chosen.status === 'paid-off' ? addMonths(startMonth, chosen.months) : null,
    startMonth,
  }
}

/** Guarda la estrategia y el abono extra elegidos. */
export class PlanService {
  private readonly settings: SettingsRepository

  constructor(settings: SettingsRepository) {
    this.settings = settings
  }

  async savePreferences(input: PlanPreferences): Promise<PlanPreferences> {
    const preferences = parseInput(planPreferencesSchema, input)
    const current = await this.settings.load()
    await this.settings.save({ ...current, ...preferences })
    return preferences
  }
}
