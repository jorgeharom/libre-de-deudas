/**
 * Importación del informe de deudas de la CMF ("Conoce tu deuda").
 *
 * Flujo en dos pasos, para que nada se guarde sin revisión:
 * 1. preview(): lee el archivo y propone una deuda por cada operación
 *    (las líneas de una misma tarjeta se agrupan) y detecta cuáles ya existen.
 * 2. apply(): guarda lo que la persona confirmó, todo en una transacción.
 */
import { assertValidDebt, assertValidSourceRefs, matchesAnySourceRef, mergeSourceRefs, updateBalance } from '../../domain/debt'
import type { Debt, DebtKind } from '../../domain/debt'
import type { CalendarDate } from '../../domain/dates'
import { DomainError } from '../../domain/errors'
import { isValidPesos, sumPesos, type Pesos } from '../../domain/money'
import { ImportValidationError, NotFoundError, ValidationError } from '../errors'
import type {
  Clock,
  DebtReport,
  DebtReportParser,
  DebtRepository,
  IdGenerator,
  ReportedOperation,
  TransactionRunner,
} from '../ports'
import { debtInputSchema, validateInput, type DebtInput } from '../schemas'
import { buildNewDebt } from './debtService'

/** Tamaño máximo del archivo a importar (un informe real pesa unos pocos KB). */
export const MAX_IMPORT_FILE_CHARS = 2_000_000

/** Deudas bajo este saldo vienen desmarcadas (suelen ser residuos de intereses). */
export const MIN_IMPORT_BALANCE = 1000

/** Tipos de crédito en cuotas fijas: su "carga financiera" es la cuota del mes. */
const INSTALLMENT_KINDS: ReadonlySet<DebtKind> = new Set<DebtKind>(['consumo', 'automotriz', 'hipotecario'])

export interface ExistingDebtSummary {
  readonly id: string
  readonly name: string
  readonly balance: Pesos
}

export interface ImportProposal {
  readonly key: string
  readonly refs: readonly string[]
  readonly institution: string
  readonly creditType: string
  readonly kind: DebtKind
  readonly suggestedName: string
  readonly balance: Pesos
  /** Solo para créditos en cuotas; en tarjetas y líneas lo informado es el total facturado. */
  readonly suggestedMinimumPayment: Pesos | null
  readonly suggestedDueDay: number | null
  readonly overdueAmount: Pesos
  /** Cuántas líneas del informe se unieron en esta propuesta. */
  readonly parts: number
  /** Deuda ya registrada que viene de estas operaciones (se actualizará su saldo). */
  readonly existingDebt: ExistingDebtSummary | null
  readonly selectedByDefault: boolean
}

export interface ImportPreview {
  readonly reportDate: CalendarDate
  readonly proposals: readonly ImportProposal[]
  readonly totalBalance: Pesos
}

export type ImportDecision =
  | {
      readonly action: 'update'
      readonly key: string
      readonly debtId: string
      readonly balance: Pesos
      readonly refs: readonly string[]
    }
  | {
      readonly action: 'create'
      readonly key: string
      readonly input: DebtInput
      readonly refs: readonly string[]
    }

export interface ImportResult {
  readonly created: number
  readonly updated: number
}

/** Arma las propuestas a partir del informe y de las deudas ya registradas. Función pura. */
export function buildImportProposals(report: DebtReport, existingDebts: readonly Debt[]): ImportPreview {
  const groups = new Map<string, ReportedOperation[]>()
  for (const operation of report.operations) {
    const key = groupKey(operation)
    const group = groups.get(key)
    if (group) group.push(operation)
    else groups.set(key, [operation])
  }

  const usedNames = new Map<string, number>()
  const proposals = [...groups.entries()].map(([key, operations]): ImportProposal => {
    const first = operations[0]
    if (!first) throw new DomainError('Grupo de operaciones vacío.')
    const refs = operations.map((operation) => operation.reference)
    const balance = sumPesos(operations.map((operation) => operation.currentAmount))
    const isInstallment = INSTALLMENT_KINDS.has(first.kind)
    const monthlyCharge = sumPesos(operations.map((operation) => operation.monthlyCharge))
    const existing = existingDebts.find((debt) => matchesAnySourceRef(debt, refs))
    return {
      key,
      refs,
      institution: first.institution,
      creditType: first.creditType,
      kind: first.kind,
      suggestedName: uniqueName(`${shortInstitutionName(first.institution)} · ${first.creditType}`, usedNames),
      balance,
      suggestedMinimumPayment: isInstallment && monthlyCharge > 0 ? monthlyCharge : null,
      suggestedDueDay: isInstallment && first.finalDueDate ? first.finalDueDate.day : null,
      overdueAmount: sumPesos(operations.map((operation) => operation.overdueAmount)),
      parts: operations.length,
      existingDebt: existing ? { id: existing.id, name: existing.name, balance: existing.balance } : null,
      selectedByDefault: existing !== undefined || balance >= MIN_IMPORT_BALANCE,
    }
  })

  proposals.sort((a, b) => b.balance - a.balance)
  return {
    reportDate: report.reportDate,
    proposals,
    totalBalance: sumPesos(proposals.map((proposal) => proposal.balance)),
  }
}

/**
 * Las líneas de una misma tarjeta comparten el número de la tarjeta dentro
 * del código de operación (el último bloque de 8 o más dígitos). El resto de
 * las operaciones se proponen por separado.
 */
function groupKey(operation: ReportedOperation): string {
  const institution = operation.institution.toLowerCase()
  if (operation.kind === 'tarjeta') {
    const digitRuns = operation.reference.match(/\d{8,}/g)
    const cardNumber = digitRuns?.at(-1)
    if (cardNumber) return `${institution}|tarjeta|${cardNumber}`
  }
  return `${institution}|${operation.reference}`
}

const KNOWN_INSTITUTIONS: readonly (readonly [RegExp, string])[] = [
  [/banco del estado/i, 'BancoEstado'],
  [/cmr falabella/i, 'CMR Falabella'],
  [/banco falabella/i, 'Banco Falabella'],
  [/banco de chile/i, 'Banco de Chile'],
  [/santander/i, 'Santander'],
  [/banco de cr[eé]dito e inversiones|\bbci\b/i, 'BCI'],
  [/scotiabank/i, 'Scotiabank'],
  [/ita[uú]/i, 'Itaú'],
  [/ripley/i, 'Ripley'],
  [/cencosud/i, 'Cencosud'],
  [/security/i, 'Security'],
  [/\bbice\b/i, 'BICE'],
  [/coopeuch/i, 'Coopeuch'],
]

/** "Banco del Estado de Chile" → "BancoEstado"; otros: sin "S.A." ni "Promotora". */
export function shortInstitutionName(institution: string): string {
  const known = KNOWN_INSTITUTIONS.find(([pattern]) => pattern.test(institution))
  if (known) return known[1]
  const cleaned = institution
    .replace(/\bS\.?\s?A\.?$/i, '')
    .replace(/^promotora\s+/i, '')
    .trim()
  return cleaned === '' ? institution.trim() : cleaned
}

function uniqueName(base: string, used: Map<string, number>): string {
  const trimmed = base.slice(0, 56).trim()
  const count = (used.get(trimmed) ?? 0) + 1
  used.set(trimmed, count)
  return count === 1 ? trimmed : `${trimmed} ${String(count)}`
}

export interface DebtImportServiceDeps {
  readonly debts: DebtRepository
  readonly parser: DebtReportParser
  readonly transactions: TransactionRunner
  readonly clock: Clock
  readonly ids: IdGenerator
}

export class DebtImportService {
  private readonly deps: DebtImportServiceDeps

  constructor(deps: DebtImportServiceDeps) {
    this.deps = deps
  }

  /** Lee el informe y propone qué importar. No guarda nada. */
  async preview(content: string): Promise<ImportPreview> {
    const report = this.deps.parser.parse(content)
    return buildImportProposals(report, await this.deps.debts.list())
  }

  /** Guarda lo confirmado. Valida todo antes y escribe en una sola transacción. */
  async apply(decisions: readonly ImportDecision[]): Promise<ImportResult> {
    if (decisions.length === 0) throw new ValidationError({ form: 'Elige al menos una deuda para importar.' })

    const errorsByKey: Record<string, Readonly<Record<string, string>>> = {}
    const creates: { readonly key: string; readonly data: DebtInput; readonly refs: readonly string[] }[] = []
    const updates: Extract<ImportDecision, { action: 'update' }>[] = []

    for (const decision of decisions) {
      try {
        assertValidSourceRefs(decision.refs)
      } catch {
        errorsByKey[decision.key] = { form: 'La deuda trae referencias inválidas.' }
        continue
      }
      if (decision.action === 'update') {
        if (!isValidPesos(decision.balance)) errorsByKey[decision.key] = { balance: 'Saldo inválido.' }
        else updates.push(decision)
        continue
      }
      const outcome = validateInput(debtInputSchema, decision.input)
      if (outcome.ok) creates.push({ key: decision.key, data: outcome.data, refs: decision.refs })
      else errorsByKey[decision.key] = outcome.fieldErrors
    }
    if (Object.keys(errorsByKey).length > 0) throw new ImportValidationError(errorsByKey)

    return this.deps.transactions.run(async () => {
      const now = this.deps.clock.now().toISOString()
      for (const update of updates) {
        const debt = await this.deps.debts.findById(update.debtId)
        if (!debt) throw new NotFoundError('Una de las deudas a actualizar ya no existe.')
        const updated: Debt = {
          ...updateBalance(debt, update.balance, now),
          sourceRefs: mergeSourceRefs(debt.sourceRefs, update.refs),
        }
        assertValidDebt(updated)
        await this.deps.debts.save(updated)
      }
      const existing = await this.deps.debts.list()
      for (const create of creates) {
        // Evita duplicar si la misma operación ya se importó (p. ej. doble toque).
        if (existing.some((debt) => matchesAnySourceRef(debt, create.refs))) {
          throw new DomainError(`"${create.data.name}" ya estaba importada. Vuelve a cargar el archivo.`)
        }
        await this.deps.debts.save(buildNewDebt(create.data, this.deps.ids.newId(), now, create.refs))
      }
      return { created: creates.length, updated: updates.length }
    })
  }
}
