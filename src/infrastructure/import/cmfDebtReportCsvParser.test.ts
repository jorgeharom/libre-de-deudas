import { describe, expect, it } from 'vitest'
import { ImportFileError } from '../../application/errors'
import { CmfDebtReportCsvParser, kindFromCreditType, parseCsv } from './cmfDebtReportCsvParser'
import { BANCO_ESTADO, CMF_HEADER, fixtureRow, sampleCmfReport } from './cmfReportFixture'

const parser = new CmfDebtReportCsvParser()

describe('CmfDebtReportCsvParser', () => {
  it('lee las operaciones del informe', () => {
    const report = parser.parse(sampleCmfReport())
    expect(report.reportDate).toEqual({ year: 2026, month: 11, day: 20 })
    expect(report.operations).toHaveLength(7)
    expect(report.operations[0]).toEqual({
      reference: '00100000XKCRE800000000001 12',
      institution: BANCO_ESTADO,
      creditType: 'Consumo',
      kind: 'consumo',
      currentAmount: 300_000,
      monthlyCharge: 50_000,
      finalDueDate: { year: 2027, month: 6, day: 5 },
      overdueAmount: 0,
    })
    // 01/01/1900 en el informe significa "sin fecha".
    expect(report.operations[1]?.finalDueDate).toBeNull()
    expect(report.operations.map((operation) => operation.kind)).toEqual([
      'consumo',
      'tarjeta',
      'tarjeta',
      'tarjeta',
      'tarjeta',
      'linea',
      'linea',
    ])
  })

  it('acepta BOM, saltos de línea de Windows, comillas y suma la mora', () => {
    const csv =
      '﻿' +
      [
        CMF_HEADER,
        fixtureRow({
          institution: 'Banco Ejemplo, S.A.',
          code: 'ABC-123',
          creditType: 'Consumo',
          charge: 10_000,
          finalDueDate: '10/10/2027',
          original: 100_000,
          current: 80_000,
          overdueFirstBracket: 5_000,
        }),
      ].join('\r\n')
    const report = parser.parse(csv)
    expect(report.operations[0]).toMatchObject({ institution: 'Banco Ejemplo, S.A.', overdueAmount: 5_000 })
  })

  it('rechaza archivos que no son el informe de la CMF', () => {
    expect(() => parser.parse('')).toThrow(ImportFileError)
    expect(() => parser.parse('nombre,monto\nTarjeta,1000')).toThrow(ImportFileError)
    expect(() => parser.parse(CMF_HEADER)).toThrow('El informe no trae deudas.')
    expect(() => parser.parse('x'.repeat(2_000_001))).toThrow(ImportFileError)
  })

  it('rechaza filas con datos inválidos', () => {
    const base = { institution: BANCO_ESTADO, code: 'OP1', creditType: 'Consumo', charge: 1, finalDueDate: '01/01/1900', original: 1, current: 1 }
    const withRow = (row: string): string => `${CMF_HEADER}\n${row}`
    expect(() => parser.parse(withRow(fixtureRow(base).replace(',1,1,1,0', ',1,-1,1,0')))).toThrow(ImportFileError)
    expect(() => parser.parse(withRow(fixtureRow({ ...base, code: 'OP<script>' })))).toThrow('código de operación inválido')
    expect(() => parser.parse(withRow(`${fixtureRow(base)},extra`))).toThrow('no tiene el formato esperado')
    expect(() => parser.parse(withRow(fixtureRow({ ...base, reportDate: '31-02-2026' })))).toThrow('fecha válida')
    expect(() => parser.parse(`${withRow(fixtureRow(base))}\n${fixtureRow(base)}`)).toThrow('repetida')
  })
})

describe('kindFromCreditType', () => {
  it('traduce los tipos de crédito del informe', () => {
    expect(kindFromCreditType('Tarjeta de crédito')).toBe('tarjeta')
    expect(kindFromCreditType('Linea de Crédito')).toBe('linea')
    expect(kindFromCreditType('Consumo')).toBe('consumo')
    expect(kindFromCreditType('Vivienda')).toBe('hipotecario')
    expect(kindFromCreditType('Comercial')).toBe('otro')
  })
})

describe('parseCsv', () => {
  it('respeta comillas, comillas escapadas y saltos de línea dentro de campos', () => {
    expect(parseCsv('a,"b,c","d ""x""","e\nf"\n1,2,3,4')).toEqual([
      ['a', 'b,c', 'd "x"', 'e\nf'],
      ['1', '2', '3', '4'],
    ])
    expect(() => parseCsv('a,"sin cerrar')).toThrow(ImportFileError)
  })
})
