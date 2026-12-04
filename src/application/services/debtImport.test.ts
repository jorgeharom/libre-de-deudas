import { describe, expect, it } from 'vitest'
import type { Debt } from '../../domain/debt'
import { DomainError } from '../../domain/errors'
import { ImportValidationError, ValidationError } from '../errors'
import type { DebtReport, DebtReportParser, ReportedOperation } from '../ports'
import {
  FixedClock,
  InMemoryDebtRepository,
  InMemoryState,
  InMemoryTransactionRunner,
  SequentialIds,
} from '../testing/inMemory'
import {
  buildImportProposals,
  DebtImportService,
  shortInstitutionName,
  type ImportDecision,
  type ImportProposal,
} from './debtImportService'

const ESTADO = 'Banco del Estado de Chile'

function operation(overrides: Partial<ReportedOperation> & Pick<ReportedOperation, 'reference'>): ReportedOperation {
  return {
    institution: ESTADO,
    creditType: 'Tarjeta de crédito',
    kind: 'tarjeta',
    currentAmount: 100_000,
    monthlyCharge: 0,
    finalDueDate: null,
    overdueAmount: 0,
    ...overrides,
  }
}

const report: DebtReport = {
  reportDate: { year: 2026, month: 11, day: 20 },
  operations: [
    operation({
      reference: 'CONSUMO1',
      creditType: 'Consumo',
      kind: 'consumo',
      currentAmount: 300_000,
      monthlyCharge: 50_000,
      finalDueDate: { year: 2027, month: 6, day: 5 },
    }),
    operation({ reference: '817013TCRETCR1234567890 11', currentAmount: 100_000, monthlyCharge: 100_000 }),
    operation({ reference: '817999TUVPTCR1234567890 11', currentAmount: 20_000 }),
    operation({ reference: '817999TCRNTCR1234567890 11', currentAmount: 900_000 }),
    operation({ reference: '00150000000000000001', institution: 'Promotora CMR Falabella S.A.', currentAmount: 400_000 }),
    operation({ reference: 'LINEA1', creditType: 'Linea de Crédito', kind: 'linea', currentAmount: 150_000 }),
    operation({ reference: 'LINEA2', creditType: 'Linea de Crédito', kind: 'linea', currentAmount: 36 }),
  ],
}

function byRef(proposals: readonly ImportProposal[], ref: string): ImportProposal {
  const proposal = proposals.find((item) => item.refs.includes(ref))
  if (!proposal) throw new Error(`Sin propuesta para ${ref}`)
  return proposal
}

describe('buildImportProposals', () => {
  it('une las líneas de una misma tarjeta y deja el resto por separado', () => {
    const preview = buildImportProposals(report, [])
    expect(preview.proposals).toHaveLength(5)
    expect(preview.totalBalance).toBe(1_870_036)
    const card = byRef(preview.proposals, '817999TCRNTCR1234567890 11')
    expect(card).toMatchObject({ parts: 3, balance: 1_020_000, kind: 'tarjeta', suggestedMinimumPayment: null })
    expect(card.suggestedName).toBe('BancoEstado · Tarjeta de crédito')
    // La CMR tiene otro número: no se une a la tarjeta de BancoEstado.
    expect(byRef(preview.proposals, '00150000000000000001')).toMatchObject({ parts: 1, suggestedName: 'CMR Falabella · Tarjeta de crédito' })
  })

  it('propone cuota y día de pago solo para créditos en cuotas', () => {
    const consumo = byRef(buildImportProposals(report, []).proposals, 'CONSUMO1')
    expect(consumo).toMatchObject({ suggestedMinimumPayment: 50_000, suggestedDueDay: 5 })
  })

  it('desmarca saldos residuales y evita nombres repetidos', () => {
    const proposals = buildImportProposals(report, []).proposals
    expect(byRef(proposals, 'LINEA2').selectedByDefault).toBe(false)
    expect(byRef(proposals, 'LINEA1').selectedByDefault).toBe(true)
    expect(byRef(proposals, 'LINEA1').suggestedName).toBe('BancoEstado · Linea de Crédito')
    expect(byRef(proposals, 'LINEA2').suggestedName).toBe('BancoEstado · Linea de Crédito 2')
  })

  it('reconoce deudas ya importadas por su código de operación', () => {
    const existing: Debt = {
      id: 'd1',
      name: 'Mi tarjeta',
      kind: 'tarjeta',
      balance: 1_500_000,
      originalBalance: 1_500_000,
      monthlyRate: 0.03,
      minimumPayment: 80_000,
      dueDay: 5,
      remainingInstallments: null,
      sourceRefs: ['817013TCRETCR1234567890 11'],
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    }
    const card = byRef(buildImportProposals(report, [existing]).proposals, '817999TUVPTCR1234567890 11')
    expect(card.existingDebt).toEqual({ id: 'd1', name: 'Mi tarjeta', balance: 1_500_000 })
  })

  it('acorta nombres de instituciones', () => {
    expect(shortInstitutionName('Banco del Estado de Chile')).toBe('BancoEstado')
    expect(shortInstitutionName('Promotora CMR Falabella S.A.')).toBe('CMR Falabella')
    expect(shortInstitutionName('Cooperativa Ejemplo S.A.')).toBe('Cooperativa Ejemplo')
  })
})

describe('DebtImportService', () => {
  const parser: DebtReportParser = { parse: () => report }

  function setup() {
    const state = new InMemoryState()
    const service = new DebtImportService({
      debts: new InMemoryDebtRepository(state),
      parser,
      transactions: new InMemoryTransactionRunner(state),
      clock: new FixedClock('2026-12-04T18:00:00.000Z'),
      ids: new SequentialIds(),
    })
    return { state, service }
  }

  function createDecision(proposal: ImportProposal, overrides: Partial<Extract<ImportDecision, { action: 'create' }>['input']> = {}): ImportDecision {
    return {
      action: 'create',
      key: proposal.key,
      refs: proposal.refs,
      input: {
        name: proposal.suggestedName,
        kind: proposal.kind,
        balance: proposal.balance,
        monthlyRate: 0.025,
        minimumPayment: proposal.suggestedMinimumPayment ?? 50_000,
        dueDay: proposal.suggestedDueDay ?? 10,
        remainingInstallments: null,
        ...overrides,
      },
    }
  }

  it('crea las deudas confirmadas con sus códigos de operación', async () => {
    const { state, service } = setup()
    const preview = await service.preview('csv')
    const card = byRef(preview.proposals, '817999TCRNTCR1234567890 11')
    const result = await service.apply([createDecision(card)])
    expect(result).toEqual({ created: 1, updated: 0 })
    const saved = [...state.debts.values()][0]
    expect(saved).toMatchObject({ balance: 1_020_000, originalBalance: 1_020_000, sourceRefs: card.refs })
  })

  it('al importar un informe nuevo actualiza el saldo en vez de duplicar', async () => {
    const { state, service } = setup()
    const first = await service.preview('csv')
    await service.apply([createDecision(byRef(first.proposals, 'CONSUMO1'))])

    const second = await service.preview('csv')
    const consumo = byRef(second.proposals, 'CONSUMO1')
    expect(consumo.existingDebt).not.toBeNull()
    const debtId = consumo.existingDebt?.id ?? ''
    await service.apply([{ action: 'update', key: consumo.key, debtId, balance: 250_000, refs: consumo.refs }])
    expect(state.debts.size).toBe(1)
    expect(state.debts.get(debtId)).toMatchObject({ balance: 250_000, originalBalance: 300_000 })
  })

  it('valida todo antes de guardar y devuelve errores por deuda', async () => {
    const { state, service } = setup()
    const preview = await service.preview('csv')
    const good = createDecision(byRef(preview.proposals, 'CONSUMO1'))
    const bad = createDecision(byRef(preview.proposals, 'LINEA1'), { monthlyRate: Number.NaN, dueDay: 40 })
    const attempt = service.apply([good, bad])
    await expect(attempt).rejects.toBeInstanceOf(ImportValidationError)
    const error = (await attempt.catch((e: unknown) => e)) as ImportValidationError
    expect(Object.keys(error.errorsByKey)).toEqual([bad.key])
    expect(Object.keys(error.errorsByKey[bad.key] ?? {}).sort()).toEqual(['dueDay', 'monthlyRate'])
    expect(state.debts.size).toBe(0)
  })

  it('no duplica si se confirma dos veces la misma importación', async () => {
    const { state, service } = setup()
    const preview = await service.preview('csv')
    const decision = createDecision(byRef(preview.proposals, 'CONSUMO1'))
    await service.apply([decision])
    await expect(service.apply([decision])).rejects.toBeInstanceOf(DomainError)
    expect(state.debts.size).toBe(1)
  })

  it('exige elegir al menos una deuda', async () => {
    const { service } = setup()
    await expect(service.apply([])).rejects.toBeInstanceOf(ValidationError)
  })
})
