import type { BudgetItemType } from '../domain/budget'
import type { DebtKind } from '../domain/debt'
import type { PayoffStrategy } from '../domain/payoff/simulate'

export const DEBT_KIND_LABELS: Readonly<Record<DebtKind, string>> = {
  tarjeta: 'Tarjeta de crédito',
  linea: 'Línea de crédito',
  consumo: 'Crédito de consumo',
  avance: 'Avance en efectivo',
  'casa-comercial': 'Casa comercial',
  automotriz: 'Crédito automotriz',
  hipotecario: 'Crédito hipotecario',
  personal: 'Préstamo de familia o amigos',
  otro: 'Otro',
}

export const STRATEGY_LABELS: Readonly<Record<PayoffStrategy, string>> = {
  avalanche: 'Avalancha',
  snowball: 'Bola de nieve',
}

export const STRATEGY_DESCRIPTIONS: Readonly<Record<PayoffStrategy, string>> = {
  avalanche: 'Abonas primero a la deuda con la tasa más alta. Pagas menos intereses en total.',
  snowball: 'Abonas primero a la deuda más chica. Cierras deudas antes y ves avances rápido.',
}

export const BUDGET_TYPE_LABELS: Readonly<Record<BudgetItemType, string>> = {
  ingreso: 'Ingreso',
  gasto: 'Gasto fijo',
}
