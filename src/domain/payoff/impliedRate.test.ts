import { describe, expect, it } from 'vitest'
import { DomainError } from '../errors'
import { impliedMonthlyRate } from './impliedRate'

describe('impliedMonthlyRate', () => {
  it('recupera la tasa de un crédito conocido', () => {
    // Crédito de 1.000.000 a 2 % mensual en 12 cuotas → cuota ≈ 94.560.
    const installment = Math.round((1_000_000 * 0.02) / (1 - Math.pow(1.02, -12)))
    expect(impliedMonthlyRate(1_000_000, installment, 12)).toBeCloseTo(0.02, 4)
  })

  it('devuelve 0 cuando las cuotas suman exactamente el saldo', () => {
    expect(impliedMonthlyRate(120_000, 10_000, 12)).toBe(0)
  })

  it('devuelve null cuando las cuotas no alcanzan para pagar el saldo', () => {
    expect(impliedMonthlyRate(1_000_000, 50_000, 12)).toBeNull()
  })

  it('devuelve null si la tasa sería absurda (más de 15 % mensual)', () => {
    expect(impliedMonthlyRate(100_000, 90_000, 12)).toBeNull()
  })

  it('rechaza cuotas restantes inválidas', () => {
    expect(() => impliedMonthlyRate(100_000, 10_000, 0)).toThrow(DomainError)
    expect(() => impliedMonthlyRate(100_000, 10_000, 1.5)).toThrow(DomainError)
  })
})
