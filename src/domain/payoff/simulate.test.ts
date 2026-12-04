import { describe, expect, it } from 'vitest'
import { DomainError } from '../errors'
import { priorityOrder, simulatePayoff, type PayoffDebt } from './simulate'

const debtA: PayoffDebt = { id: 'a', balance: 1000, monthlyRate: 0.05, minimumPayment: 100 }
const debtB: PayoffDebt = { id: 'b', balance: 500, monthlyRate: 0.01, minimumPayment: 100 }

describe('simulatePayoff', () => {
  it('calcula una deuda simple mes a mes (intereses primero, luego el pago)', () => {
    // Mes 1: 1000 + 100 de interés = 1100 − 600 = 500.
    // Mes 2: 500 + 50 = 550 − 550 = 0.
    const result = simulatePayoff([{ id: 'x', balance: 1000, monthlyRate: 0.1, minimumPayment: 600 }], {
      mode: 'minimum',
      extraMonthly: 0,
    })
    expect(result.status).toBe('paid-off')
    expect(result.months).toBe(2)
    expect(result.totalInterest).toBe(150)
    expect(result.totalPaid).toBe(1150)
    expect(result.timeline).toEqual([
      { month: 0, totalBalance: 1000 },
      { month: 1, totalBalance: 500 },
      { month: 2, totalBalance: 0 },
    ])
    expect(result.debts).toEqual([{ debtId: 'x', payoffMonth: 2, interestPaid: 150, totalPaid: 1150 }])
  })

  it('avalancha: ataca la tasa más alta y traspasa la cuota liberada', () => {
    // Calculado a mano (ver comentarios del caso bola de nieve para el contraste).
    const result = simulatePayoff([debtA, debtB], { mode: 'avalanche', extraMonthly: 300 })
    expect(result.status).toBe('paid-off')
    expect(result.priority).toEqual(['a', 'b'])
    expect(result.monthlyCommitment).toBe(500)
    expect(result.months).toBe(4)
    expect(result.totalInterest).toBe(110)
    expect(result.debts.find((d) => d.debtId === 'a')?.payoffMonth).toBe(3)
    expect(result.debts.find((d) => d.debtId === 'b')?.payoffMonth).toBe(4)
    // Lo pagado = deuda inicial + intereses.
    expect(result.totalPaid).toBe(1500 + 110)
  })

  it('bola de nieve: ataca el saldo más chico primero', () => {
    const result = simulatePayoff([debtA, debtB], { mode: 'snowball', extraMonthly: 300 })
    expect(result.status).toBe('paid-off')
    expect(result.priority).toEqual(['b', 'a'])
    expect(result.months).toBe(4)
    expect(result.totalInterest).toBe(141)
    expect(result.debts.find((d) => d.debtId === 'b')?.payoffMonth).toBe(2)
    expect(result.debts.find((d) => d.debtId === 'a')?.payoffMonth).toBe(4)
  })

  it('pagar solo mínimos sale más caro que cualquier estrategia con abono extra', () => {
    const minimum = simulatePayoff([debtA, debtB], { mode: 'minimum', extraMonthly: 300 })
    const avalanche = simulatePayoff([debtA, debtB], { mode: 'avalanche', extraMonthly: 300 })
    expect(minimum.status).toBe('paid-off')
    expect(minimum.monthlyCommitment).toBe(200) // el abono extra se ignora
    expect(minimum.totalInterest).toBeGreaterThan(avalanche.totalInterest)
    expect(minimum.months).toBeGreaterThan(avalanche.months)
  })

  it('el saldo total nunca sube cuando el plan es viable', () => {
    const result = simulatePayoff(
      [
        { id: 'tarjeta', balance: 1_850_000, monthlyRate: 0.028, minimumPayment: 95_000 },
        { id: 'consumo', balance: 3_200_000, monthlyRate: 0.0165, minimumPayment: 142_000 },
        { id: 'avance', balance: 420_000, monthlyRate: 0.031, minimumPayment: 38_000 },
      ],
      { mode: 'avalanche', extraMonthly: 80_000 },
    )
    expect(result.status).toBe('paid-off')
    for (let i = 1; i < result.timeline.length; i++) {
      const current = result.timeline[i]
      const previous = result.timeline[i - 1]
      expect(current && previous && current.totalBalance <= previous.totalBalance).toBe(true)
    }
    expect(result.timeline.at(-1)?.totalBalance).toBe(0)
  })

  it('detecta una cuota que no cubre los intereses', () => {
    // 3 % de 100.000 = 3.000 de interés; una cuota de 3.000 no baja la deuda.
    const result = simulatePayoff([{ id: 'trampa', balance: 100_000, monthlyRate: 0.03, minimumPayment: 3000 }], {
      mode: 'minimum',
      extraMonthly: 0,
    })
    expect(result.status).toBe('payment-below-interest')
    expect(result.problemDebtIds).toEqual(['trampa'])
    expect(result.months).toBe(0)
  })

  it('un abono extra suficiente rescata una deuda cuya cuota no cubre intereses', () => {
    const result = simulatePayoff([{ id: 'trampa', balance: 100_000, monthlyRate: 0.03, minimumPayment: 3000 }], {
      mode: 'avalanche',
      extraMonthly: 10_000,
    })
    expect(result.status).toBe('paid-off')
  })

  it('respeta el horizonte máximo', () => {
    const result = simulatePayoff([{ id: 'lenta', balance: 1_000_000, monthlyRate: 0.01, minimumPayment: 10_100 }], {
      mode: 'minimum',
      extraMonthly: 0,
      maxMonths: 12,
    })
    expect(result.status).toBe('max-months')
    expect(result.months).toBe(12)
    expect(result.debts[0]?.payoffMonth).toBeNull()
  })

  it('sin deudas vigentes el plan ya está terminado', () => {
    const result = simulatePayoff([{ id: 'pagada', balance: 0, monthlyRate: 0.02, minimumPayment: 10_000 }], {
      mode: 'avalanche',
      extraMonthly: 50_000,
    })
    expect(result.status).toBe('paid-off')
    expect(result.months).toBe(0)
    expect(result.debts).toEqual([{ debtId: 'pagada', payoffMonth: 0, interestPaid: 0, totalPaid: 0 }])
  })

  it('rechaza datos inválidos', () => {
    expect(() => simulatePayoff([{ ...debtA, balance: -1 }], { mode: 'minimum', extraMonthly: 0 })).toThrow(DomainError)
    expect(() => simulatePayoff([{ ...debtA, monthlyRate: 0.5 }], { mode: 'minimum', extraMonthly: 0 })).toThrow(
      DomainError,
    )
    expect(() => simulatePayoff([debtA], { mode: 'avalanche', extraMonthly: 10.5 })).toThrow(DomainError)
  })
})

describe('priorityOrder', () => {
  it('avalancha ordena por tasa y desempata por saldo', () => {
    const debts: PayoffDebt[] = [
      { id: 'baja', balance: 100, monthlyRate: 0.01, minimumPayment: 10 },
      { id: 'alta-grande', balance: 900, monthlyRate: 0.03, minimumPayment: 10 },
      { id: 'alta-chica', balance: 200, monthlyRate: 0.03, minimumPayment: 10 },
    ]
    expect(priorityOrder(debts, 'avalanche').map((d) => d.id)).toEqual(['alta-chica', 'alta-grande', 'baja'])
  })

  it('bola de nieve ordena por saldo y desempata por tasa', () => {
    const debts: PayoffDebt[] = [
      { id: 'grande', balance: 900, monthlyRate: 0.03, minimumPayment: 10 },
      { id: 'chica-baja', balance: 100, monthlyRate: 0.01, minimumPayment: 10 },
      { id: 'chica-alta', balance: 100, monthlyRate: 0.02, minimumPayment: 10 },
    ]
    expect(priorityOrder(debts, 'snowball').map((d) => d.id)).toEqual(['chica-alta', 'chica-baja', 'grande'])
  })
})
