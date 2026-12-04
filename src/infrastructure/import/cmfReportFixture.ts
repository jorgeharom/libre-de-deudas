/**
 * Informe de deudas CMF ficticio para pruebas: mismo formato (encabezado
 * real), pero con RUT, códigos y montos inventados. Solo lo usan las pruebas.
 */

export const CMF_HEADER = [
  'FECHA',
  'INSTITUCIÓN FINANCIERA',
  'RUT',
  'TIPO PERSONA',
  'CÓDIGO DE LA OPERACIÓN',
  'DEUDA COMUNICADA AL BOLETÍN DE INFORMACIONES COMERCIALES',
  'TIPO DE DEUDOR',
  'TIPO DE CRÉDITO',
  'FECHA DE OTORGAMIENTO',
  'CARGA FINANCIERA',
  'FECHA VENCIMIENTO FINAL PACTADA EN LA OPERACIÓN',
  'VALOR DE LA GARANTÍA REAL INMOBILIARIA',
  'VALOR DE LA GARANTÍA REAL MOBILIARIA',
  'VALOR DE LA GARANTÍA FINANCIERA',
  'VALOR DE LA GARANTÍA PERSONAL (AVAL O FIANZA)',
  'MONTO ORIGINAL DE LAS OPERACIÓN',
  'MONTO ACTUAL DE LA OPERACIÓN',
  'MONTO AL DÍA',
  'MONTO MORA 1er TRAMO',
  'MONTO MORA 2do TRAMO',
  'MONTO MORA 3er TRAMO',
  'MONTO MORA 4to TRAMO',
  'MONTO MORA 5to TRAMO',
  'MONTO MORA 6to TRAMO',
  'MONTO MORA 7mo TRAMO',
  'MONTO MORA 8vo TRAMO',
  'MONTO MORA 9no TRAMO',
  'MORA ACTUAL',
  'DEUDA RENEGOCIADA',
  'DEUDA ACELERADA',
].join(',')

export interface FixtureRow {
  readonly institution: string
  readonly code: string
  readonly creditType: string
  readonly charge: number
  readonly finalDueDate: string
  readonly original: number
  readonly current: number
  readonly overdueFirstBracket?: number
  readonly reportDate?: string
}

export function fixtureRow(row: FixtureRow): string {
  const overdue = row.overdueFirstBracket ?? 0
  const institution = row.institution.includes(',') ? `"${row.institution}"` : row.institution
  return [
    row.reportDate ?? '20-11-2026',
    institution,
    '11111111-1',
    '1',
    row.code,
    '4',
    '1',
    row.creditType,
    '01/02/2025',
    String(row.charge),
    row.finalDueDate,
    '0',
    '0',
    '0',
    '0',
    String(row.original),
    String(row.current),
    String(row.current - overdue),
    String(overdue),
    '0',
    '0',
    '0',
    '0',
    '0',
    '0',
    '0',
    '0',
    '0',
    '2',
    '2',
  ].join(',')
}

export const BANCO_ESTADO = 'Banco del Estado de Chile'

/** Informe con: un crédito de consumo, una tarjeta en 3 líneas, otra tarjeta, dos líneas de crédito. */
export function sampleCmfReport(): string {
  return [
    CMF_HEADER,
    fixtureRow({ institution: BANCO_ESTADO, code: '00100000XKCRE800000000001   12', creditType: 'Consumo', charge: 50_000, finalDueDate: '05/06/2027', original: 600_000, current: 300_000 }),
    fixtureRow({ institution: BANCO_ESTADO, code: '817013TCRETCR1234567890     11', creditType: 'Tarjeta de crédito', charge: 100_000, finalDueDate: '01/01/1900', original: 500_000, current: 100_000 }),
    fixtureRow({ institution: BANCO_ESTADO, code: '817999TUVPTCR1234567890     11', creditType: 'Tarjeta de crédito', charge: 20_000, finalDueDate: '01/01/1900', original: 250_000, current: 20_000 }),
    fixtureRow({ institution: BANCO_ESTADO, code: '817999TCRNTCR1234567890     11', creditType: 'Tarjeta de crédito', charge: 850_000, finalDueDate: '01/01/1900', original: 2_000_000, current: 900_000 }),
    fixtureRow({ institution: 'Promotora CMR Falabella S.A.', code: '00150000000000000001', creditType: 'Tarjeta de crédito', charge: 0, finalDueDate: '01/01/1900', original: 800_000, current: 400_000 }),
    fixtureRow({ institution: BANCO_ESTADO, code: '81799921COLCR600000000001   19', creditType: 'Linea de Crédito', charge: 150_000, finalDueDate: '01/01/1900', original: 500_000, current: 150_000 }),
    fixtureRow({ institution: BANCO_ESTADO, code: '81799921CNCTE600000000002   19', creditType: 'Linea de Crédito', charge: 36, finalDueDate: '01/01/1900', original: 36, current: 36 }),
    '',
  ].join('\n')
}
