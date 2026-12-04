import { assertValidDebt, updateBalance, type Debt } from '../../domain/debt'
import { NotFoundError } from '../errors'
import type { Clock, DebtRepository, IdGenerator, PaymentRepository, TransactionRunner } from '../ports'
import {
  balanceUpdateSchema,
  debtInputSchema,
  debtUpdateSchema,
  parseInput,
  type BalanceUpdateInput,
  type DebtInput,
  type DebtUpdateInput,
} from '../schemas'

/**
 * Arma una deuda nueva a partir de datos ya validados. La usan el registro
 * manual y la importación del informe CMF, para que ambas sigan las mismas reglas.
 */
export function buildNewDebt(data: DebtInput, id: string, nowIso: string, sourceRefs: readonly string[]): Debt {
  const debt: Debt = {
    id,
    ...data,
    originalBalance: data.balance,
    sourceRefs: [...sourceRefs],
    createdAt: nowIso,
    updatedAt: nowIso,
  }
  assertValidDebt(debt)
  return debt
}

export interface DebtServiceDeps {
  readonly debts: DebtRepository
  readonly payments: PaymentRepository
  readonly transactions: TransactionRunner
  readonly clock: Clock
  readonly ids: IdGenerator
}

/** Casos de uso de deudas: registrar, editar, actualizar saldo y eliminar. */
export class DebtService {
  private readonly deps: DebtServiceDeps

  constructor(deps: DebtServiceDeps) {
    this.deps = deps
  }

  async create(input: DebtInput): Promise<Debt> {
    const data = parseInput(debtInputSchema, input)
    const debt = buildNewDebt(data, this.deps.ids.newId(), this.deps.clock.now().toISOString(), [])
    await this.deps.debts.save(debt)
    return debt
  }

  async update(id: string, input: DebtUpdateInput): Promise<Debt> {
    const data = parseInput(debtUpdateSchema, input)
    const existing = await this.require(id)
    const debt: Debt = { ...existing, ...data, updatedAt: this.deps.clock.now().toISOString() }
    assertValidDebt(debt)
    await this.deps.debts.save(debt)
    return debt
  }

  /** Reemplaza el saldo con el del estado de cuenta (incluye intereses y compras nuevas). */
  async updateBalance(id: string, input: BalanceUpdateInput): Promise<Debt> {
    const { balance } = parseInput(balanceUpdateSchema, input)
    const existing = await this.require(id)
    const debt = updateBalance(existing, balance, this.deps.clock.now().toISOString())
    assertValidDebt(debt)
    await this.deps.debts.save(debt)
    return debt
  }

  /** Elimina la deuda y sus pagos en una sola transacción. */
  async remove(id: string): Promise<void> {
    await this.deps.transactions.run(async () => {
      await this.require(id)
      await this.deps.payments.removeByDebt(id)
      await this.deps.debts.remove(id)
    })
  }

  private async require(id: string): Promise<Debt> {
    const debt = await this.deps.debts.findById(id)
    if (!debt) throw new NotFoundError('La deuda ya no existe.')
    return debt
  }
}
