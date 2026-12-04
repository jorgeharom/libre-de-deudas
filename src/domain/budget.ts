import type { Debt } from './debt'
import { DomainError } from './errors'
import { assertValidPesos, sumPesos, type Pesos } from './money'

export const BUDGET_ITEM_TYPES = ['ingreso', 'gasto'] as const
export type BudgetItemType = (typeof BUDGET_ITEM_TYPES)[number]

export const MAX_BUDGET_NAME_LENGTH = 60

/** Ingreso o gasto fijo mensual (sueldo, arriendo, cuentas básicas, etc.). */
export interface BudgetItem {
  readonly id: string
  readonly type: BudgetItemType
  readonly name: string
  readonly amount: Pesos
  readonly createdAt: string
  readonly updatedAt: string
}

export interface BudgetSummary {
  readonly totalIncome: Pesos
  readonly totalExpenses: Pesos
  /** Suma de cuotas mínimas de las deudas que siguen vigentes. */
  readonly totalMinimumPayments: Pesos
  /** Lo que sobra cada mes. Si es negativo, hay déficit. */
  readonly available: number
  /** Monto sugerido para abonar extra a las deudas (nunca negativo). */
  readonly suggestedExtra: Pesos
}

export function assertValidBudgetItem(item: BudgetItem): void {
  if (item.id.trim() === '') throw new DomainError('El ítem no tiene identificador.')
  const name = item.name.trim()
  if (name === '' || name.length > MAX_BUDGET_NAME_LENGTH) {
    throw new DomainError(`El nombre debe tener entre 1 y ${String(MAX_BUDGET_NAME_LENGTH)} caracteres.`)
  }
  assertValidPesos(item.amount, 'Monto')
}

export function summarizeBudget(
  items: readonly BudgetItem[],
  debts: readonly Pick<Debt, 'balance' | 'minimumPayment'>[],
): BudgetSummary {
  const totalIncome = sumPesos(items.filter((item) => item.type === 'ingreso').map((item) => item.amount))
  const totalExpenses = sumPesos(items.filter((item) => item.type === 'gasto').map((item) => item.amount))
  const totalMinimumPayments = sumPesos(
    debts.filter((debt) => debt.balance > 0).map((debt) => Math.min(debt.minimumPayment, debt.balance)),
  )
  const available = totalIncome - totalExpenses - totalMinimumPayments
  return {
    totalIncome,
    totalExpenses,
    totalMinimumPayments,
    available,
    suggestedExtra: Math.max(0, available),
  }
}
