import { MAX_MONTHLY_RATE } from '../debt'
import { DomainError } from '../errors'
import { assertValidPesos, sumPesos, type Pesos } from '../money'

/**
 * Estrategias para decidir a qué deuda va el abono extra:
 * - avalanche ("avalancha"): primero la tasa más alta → se pagan menos intereses.
 * - snowball ("bola de nieve"): primero el saldo más chico → se cierran deudas antes.
 */
export const PAYOFF_STRATEGIES = ['avalanche', 'snowball'] as const
export type PayoffStrategy = (typeof PAYOFF_STRATEGIES)[number]

/** `minimum` = escenario de referencia pagando solo las cuotas mínimas. */
export type SimulationMode = PayoffStrategy | 'minimum'

/** Datos de una deuda que necesita la simulación. */
export interface PayoffDebt {
  readonly id: string
  readonly balance: Pesos
  readonly monthlyRate: number
  readonly minimumPayment: Pesos
}

export type SimulationStatus =
  /** Todas las deudas quedan pagadas. */
  | 'paid-off'
  /** Lo que se paga al mes no alcanza a cubrir los intereses: la deuda nunca baja. */
  | 'payment-below-interest'
  /** No se alcanza a pagar dentro del horizonte máximo de la simulación. */
  | 'max-months'

export interface DebtPayoffResult {
  readonly debtId: string
  /** Mes (desde 1) en que la deuda queda en cero, o null si no se paga. */
  readonly payoffMonth: number | null
  readonly interestPaid: Pesos
  readonly totalPaid: Pesos
}

export interface MonthPoint {
  /** 0 = hoy, 1 = primer mes de pagos, etc. */
  readonly month: number
  readonly totalBalance: Pesos
}

export interface SimulationResult {
  readonly mode: SimulationMode
  readonly status: SimulationStatus
  /** Meses simulados. Si status es 'paid-off', es cuánto falta para quedar sin deudas. */
  readonly months: number
  readonly totalInterest: Pesos
  readonly totalPaid: Pesos
  /** Lo que se paga cada mes en total (cuotas mínimas + abono extra). */
  readonly monthlyCommitment: Pesos
  /** Orden en que se atacan las deudas con el abono extra (vacío en modo 'minimum'). */
  readonly priority: readonly string[]
  readonly debts: readonly DebtPayoffResult[]
  readonly timeline: readonly MonthPoint[]
  /** Deudas cuya cuota no cubre los intereses (causa de 'payment-below-interest'). */
  readonly problemDebtIds: readonly string[]
}

export interface SimulationOptions {
  readonly mode: SimulationMode
  /** Abono adicional al mes sobre las cuotas mínimas (se ignora en modo 'minimum'). */
  readonly extraMonthly: Pesos
  /** Horizonte máximo en meses. Por defecto 50 años. */
  readonly maxMonths?: number
}

export const DEFAULT_MAX_MONTHS = 600

/** Orden de prioridad para el abono extra según la estrategia. */
export function priorityOrder(debts: readonly PayoffDebt[], strategy: PayoffStrategy): PayoffDebt[] {
  const byId = (a: PayoffDebt, b: PayoffDebt): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const sorted = [...debts]
  if (strategy === 'avalanche') {
    sorted.sort((a, b) => b.monthlyRate - a.monthlyRate || a.balance - b.balance || byId(a, b))
  } else {
    sorted.sort((a, b) => a.balance - b.balance || b.monthlyRate - a.monthlyRate || byId(a, b))
  }
  return sorted
}

/**
 * Simula mes a mes el pago de un grupo de deudas.
 *
 * Supuestos (los mismos que usan las calculadoras de pago de deudas):
 * - Cada mes primero se cargan los intereses sobre el saldo y luego se paga.
 * - Se paga siempre la cuota mínima de cada deuda vigente.
 * - En las estrategias, el total mensual se mantiene: cuando una deuda se
 *   termina, su cuota se suma al abono extra de la siguiente ("efecto bola").
 * - Montos redondeados al peso en cada paso.
 */
export function simulatePayoff(debts: readonly PayoffDebt[], options: SimulationOptions): SimulationResult {
  const { mode } = options
  const maxMonths = options.maxMonths ?? DEFAULT_MAX_MONTHS
  if (!Number.isInteger(maxMonths) || maxMonths < 1) throw new DomainError('El horizonte de meses no es válido.')
  assertValidPesos(options.extraMonthly, 'Abono extra')
  debts.forEach(assertValidPayoffDebt)

  const active = debts.filter((debt) => debt.balance > 0)
  const extra = mode === 'minimum' ? 0 : options.extraMonthly
  const monthlyCommitment = sumPesos(active.map((debt) => debt.minimumPayment)) + extra
  const priority = mode === 'minimum' ? [] : priorityOrder(active, mode).map((debt) => debt.id)

  const balances = new Map(active.map((debt) => [debt.id, debt.balance]))
  const interestPaid = new Map(active.map((debt) => [debt.id, 0]))
  const totalPaid = new Map(active.map((debt) => [debt.id, 0]))
  const payoffMonth = new Map<string, number>()
  const timeline: MonthPoint[] = [{ month: 0, totalBalance: sumPesos([...balances.values()]) }]

  const problemDebtIds = findProblemDebts(active, mode, monthlyCommitment)
  if (problemDebtIds.length > 0) {
    return buildResult('payment-below-interest', 0)
  }
  if (active.length === 0) {
    return buildResult('paid-off', 0)
  }

  for (let month = 1; month <= maxMonths; month++) {
    // 1. Intereses del mes.
    for (const debt of active) {
      const balance = getOrZero(balances, debt.id)
      if (balance === 0) continue
      const interest = Math.round(balance * debt.monthlyRate)
      balances.set(debt.id, balance + interest)
      interestPaid.set(debt.id, getOrZero(interestPaid, debt.id) + interest)
    }

    // 2. Cuotas mínimas.
    let pool = monthlyCommitment
    for (const debt of active) {
      const paid = pay(debt.id, debt.minimumPayment, month)
      pool -= paid
    }

    // 3. Abono extra según la prioridad de la estrategia.
    for (const debtId of priority) {
      if (pool <= 0) break
      pool -= pay(debtId, pool, month)
    }

    const totalBalance = sumPesos([...balances.values()])
    timeline.push({ month, totalBalance })
    if (totalBalance === 0) return buildResult('paid-off', month)
  }

  return buildResult('max-months', maxMonths)

  function pay(debtId: string, amount: Pesos, month: number): Pesos {
    const balance = getOrZero(balances, debtId)
    if (balance === 0 || amount <= 0) return 0
    const payment = Math.min(amount, balance)
    balances.set(debtId, balance - payment)
    totalPaid.set(debtId, getOrZero(totalPaid, debtId) + payment)
    if (balance - payment === 0) payoffMonth.set(debtId, month)
    return payment
  }

  function buildResult(status: SimulationStatus, months: number): SimulationResult {
    const debtResults = debts.map((debt): DebtPayoffResult => {
      const alreadyPaid = debt.balance === 0
      return {
        debtId: debt.id,
        payoffMonth: alreadyPaid ? 0 : (payoffMonth.get(debt.id) ?? null),
        interestPaid: getOrZero(interestPaid, debt.id),
        totalPaid: getOrZero(totalPaid, debt.id),
      }
    })
    return {
      mode,
      status,
      months,
      totalInterest: sumPesos(debtResults.map((result) => result.interestPaid)),
      totalPaid: sumPesos(debtResults.map((result) => result.totalPaid)),
      monthlyCommitment,
      priority,
      debts: debtResults,
      timeline,
      problemDebtIds,
    }
  }
}

/**
 * Detecta de entrada los casos que nunca terminan:
 * - Modo 'minimum': alguna cuota no cubre sus propios intereses.
 * - Estrategias: el pago total del mes no cubre los intereses totales.
 *   En ese caso se señalan las deudas cuya cuota no cubre su interés
 *   (o todas, si ninguna en particular es la culpable).
 */
function findProblemDebts(active: readonly PayoffDebt[], mode: SimulationMode, monthlyCommitment: Pesos): string[] {
  const interestOf = (debt: PayoffDebt): Pesos => Math.round(debt.balance * debt.monthlyRate)
  const notCovering = active.filter((debt) => debt.minimumPayment <= interestOf(debt)).map((debt) => debt.id)
  if (mode === 'minimum') return notCovering
  const totalInterest = sumPesos(active.map(interestOf))
  if (active.length > 0 && monthlyCommitment <= totalInterest) {
    return notCovering.length > 0 ? notCovering : active.map((debt) => debt.id)
  }
  return []
}

function assertValidPayoffDebt(debt: PayoffDebt): void {
  assertValidPesos(debt.balance, 'Saldo')
  assertValidPesos(debt.minimumPayment, 'Cuota')
  if (!Number.isFinite(debt.monthlyRate) || debt.monthlyRate < 0 || debt.monthlyRate > MAX_MONTHLY_RATE) {
    throw new DomainError('La tasa mensual debe estar entre 0 % y 15 %.')
  }
}

function getOrZero(map: ReadonlyMap<string, number>, key: string): number {
  return map.get(key) ?? 0
}
