import { describe, expect, it } from 'vitest'
import {
  formatMoneyInput,
  parseInteger,
  parseMoneyInput,
  parseOptionalInteger,
  parsePercentInput,
  percentToInput,
} from './input'

describe('entrada de montos', () => {
  it('acepta formatos chilenos comunes', () => {
    expect(parseMoneyInput('1.234.567')).toBe(1_234_567)
    expect(parseMoneyInput('$ 45.000')).toBe(45_000)
    expect(parseMoneyInput('45000')).toBe(45_000)
  })

  it('rechaza decimales, negativos y texto', () => {
    expect(parseMoneyInput('')).toBeNaN()
    expect(parseMoneyInput('12,5')).toBeNaN()
    expect(parseMoneyInput('-100')).toBeNaN()
    expect(parseMoneyInput('mil')).toBeNaN()
    expect(parseMoneyInput('99999999999999')).toBeNaN()
  })

  it('formatea mientras se escribe', () => {
    expect(formatMoneyInput('1234567')).toBe('1.234.567')
    expect(formatMoneyInput('$0045a00')).toBe('4.500')
    expect(formatMoneyInput('')).toBe('')
  })
})

describe('entrada de porcentajes', () => {
  it('acepta coma o punto decimal', () => {
    expect(parsePercentInput('2,5')).toBe(0.025)
    expect(parsePercentInput('2.5')).toBe(0.025)
    expect(parsePercentInput('1,85 %')).toBe(0.0185)
    expect(parsePercentInput('0')).toBe(0)
  })

  it('rechaza texto inválido', () => {
    expect(parsePercentInput('')).toBeNaN()
    expect(parsePercentInput('dos')).toBeNaN()
    expect(parsePercentInput('1,2,3')).toBeNaN()
  })

  it('convierte una fracción al texto del campo', () => {
    expect(percentToInput(0.025)).toBe('2,5')
    expect(percentToInput(0.0185)).toBe('1,85')
  })
})

describe('entrada de enteros', () => {
  it('cuotas opcionales y día obligatorio', () => {
    expect(parseOptionalInteger('')).toBeNull()
    expect(parseOptionalInteger('24')).toBe(24)
    expect(parseOptionalInteger('2.5')).toBeNaN()
    expect(parseInteger('15')).toBe(15)
    expect(parseInteger('')).toBeNaN()
  })
})
