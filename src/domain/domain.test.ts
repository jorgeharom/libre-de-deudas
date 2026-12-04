import { describe, expect, it } from 'vitest'
import { summarizeBudget, type BudgetItem } from './budget'
import {
  addMonths,
  daysBetween,
  dueDateInMonth,
  isIsoDate,
  nextDueDate,
  parseIsoDate,
  toIsoDate,
} from './dates'
import {
  applyPayment,
  assertValidDebt,
  matchesAnySourceRef,
  mergeSourceRefs,
  monthlyInterest,
  paymentCoversInterest,
  payoffProgress,
  revertPayment,
  updateBalance,
  type Debt,
} from './debt'
import { DomainError } from './errors'
import { isValidPesos } from './money'

const NOW = '2026-12-04T17:00:00.000Z'

function makeDebt(overrides: Partial<Debt> = {}): Debt {
  return {
    id: 'd1',
    name: 'Tarjeta',
    kind: 'tarjeta',
    balance: 500_000,
    originalBalance: 500_000,
    monthlyRate: 0.025,
    minimumPayment: 40_000,
    dueDay: 5,
    remainingInstallments: null,
    sourceRefs: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

describe('money', () => {
  it('acepta solo enteros no negativos', () => {
    expect(isValidPesos(0)).toBe(true)
    expect(isValidPesos(1_500_000)).toBe(true)
    expect(isValidPesos(-1)).toBe(false)
    expect(isValidPesos(10.5)).toBe(false)
    expect(isValidPesos(Number.NaN)).toBe(false)
    expect(isValidPesos(Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('dates', () => {
  it('ajusta el vencimiento al último día cuando el mes es más corto', () => {
    expect(dueDateInMonth({ year: 2027, month: 2 }, 31)).toEqual({ year: 2027, month: 2, day: 28 })
    expect(dueDateInMonth({ year: 2028, month: 2 }, 30)).toEqual({ year: 2028, month: 2, day: 29 })
    expect(dueDateInMonth({ year: 2027, month: 4 }, 31)).toEqual({ year: 2027, month: 4, day: 30 })
  })

  it('calcula el próximo vencimiento incluyendo hoy', () => {
    const today = { year: 2026, month: 12, day: 4 }
    expect(nextDueDate(today, 4)).toEqual({ year: 2026, month: 12, day: 4 })
    expect(nextDueDate(today, 10)).toEqual({ year: 2026, month: 12, day: 10 })
    expect(nextDueDate(today, 1)).toEqual({ year: 2027, month: 1, day: 1 })
  })

  it('suma meses cruzando el año', () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
    expect(addMonths({ year: 2026, month: 12 }, 26)).toEqual({ year: 2029, month: 2 })
  })

  it('valida y convierte fechas ISO', () => {
    expect(parseIsoDate('2026-12-04')).toEqual({ year: 2026, month: 12, day: 4 })
    expect(toIsoDate({ year: 2027, month: 1, day: 9 })).toBe('2027-01-09')
    expect(isIsoDate('2027-02-30')).toBe(false)
    expect(isIsoDate('04-12-2026')).toBe(false)
  })

  it('cuenta días entre fechas', () => {
    expect(daysBetween({ year: 2026, month: 12, day: 4 }, { year: 2027, month: 1, day: 5 })).toBe(32)
  })
})

describe('debt', () => {
  it('valida las invariantes', () => {
    expect(() => assertValidDebt(makeDebt())).not.toThrow()
    expect(() => assertValidDebt(makeDebt({ name: '  ' }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ monthlyRate: 0.25 }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ dueDay: 32 }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ balance: 10.5 }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ remainingInstallments: 0 }))).toThrow(DomainError)
  })

  it('valida las referencias a operaciones del informe CMF', () => {
    expect(() => assertValidDebt(makeDebt({ sourceRefs: ['817999TCRNTCR1234567890 11'] }))).not.toThrow()
    expect(() => assertValidDebt(makeDebt({ sourceRefs: ['a;b'] }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ sourceRefs: ['x', 'x'] }))).toThrow(DomainError)
    expect(() => assertValidDebt(makeDebt({ sourceRefs: ['x'.repeat(65)] }))).toThrow(DomainError)
  })

  it('une referencias sin repetir y detecta coincidencias', () => {
    expect(mergeSourceRefs(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c'])
    expect(matchesAnySourceRef(makeDebt({ sourceRefs: ['a', 'b'] }), ['z', 'b'])).toBe(true)
    expect(matchesAnySourceRef(makeDebt({ sourceRefs: [] }), ['a'])).toBe(false)
  })

  it('calcula el interés mensual y si la cuota lo cubre', () => {
    expect(monthlyInterest(makeDebt())).toBe(12_500)
    expect(paymentCoversInterest(makeDebt())).toBe(true)
    expect(paymentCoversInterest(makeDebt({ minimumPayment: 12_500 }))).toBe(false)
    expect(paymentCoversInterest(makeDebt({ balance: 0, minimumPayment: 0 }))).toBe(true)
  })

  it('aplica y revierte pagos sin dejar saldos negativos', () => {
    const later = '2026-12-05T10:00:00.000Z'
    const paid = applyPayment(makeDebt(), 100_000, later)
    expect(paid.balance).toBe(400_000)
    expect(paid.updatedAt).toBe(later)
    expect(revertPayment(paid, 100_000, later).balance).toBe(500_000)
    expect(() => applyPayment(makeDebt(), 600_000, later)).toThrow(DomainError)
    expect(() => applyPayment(makeDebt(), 0, later)).toThrow(DomainError)
    expect(updateBalance(makeDebt(), 480_000, later).balance).toBe(480_000)
  })

  it('mide el avance total', () => {
    expect(payoffProgress([])).toBe(0)
    expect(
      payoffProgress([
        { balance: 250, originalBalance: 1000 },
        { balance: 0, originalBalance: 1000 },
      ]),
    ).toBeCloseTo(0.875)
    // Si la deuda creció, el avance no es negativo.
    expect(payoffProgress([{ balance: 1500, originalBalance: 1000 }])).toBe(0)
  })
})

describe('budget', () => {
  const item = (type: BudgetItem['type'], amount: number): BudgetItem => ({
    id: `${type}-${String(amount)}`,
    type,
    name: type,
    amount,
    createdAt: NOW,
    updatedAt: NOW,
  })

  it('calcula lo disponible para abonar', () => {
    const summary = summarizeBudget(
      [item('ingreso', 1_200_000), item('gasto', 450_000), item('gasto', 150_000)],
      [makeDebt({ minimumPayment: 40_000 }), makeDebt({ id: 'd2', minimumPayment: 60_000 })],
    )
    expect(summary).toEqual({
      totalIncome: 1_200_000,
      totalExpenses: 600_000,
      totalMinimumPayments: 100_000,
      available: 500_000,
      suggestedExtra: 500_000,
    })
  })

  it('no sugiere abonos cuando hay déficit e ignora deudas pagadas', () => {
    const summary = summarizeBudget(
      [item('ingreso', 300_000), item('gasto', 280_000)],
      [makeDebt({ minimumPayment: 40_000 }), makeDebt({ id: 'pagada', balance: 0, minimumPayment: 90_000 })],
    )
    expect(summary.available).toBe(-20_000)
    expect(summary.suggestedExtra).toBe(0)
    expect(summary.totalMinimumPayments).toBe(40_000)
  })
})
