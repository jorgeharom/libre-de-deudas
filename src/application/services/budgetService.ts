import { assertValidBudgetItem, type BudgetItem } from '../../domain/budget'
import { NotFoundError } from '../errors'
import type { BudgetItemRepository, Clock, IdGenerator } from '../ports'
import { budgetItemInputSchema, parseInput, type BudgetItemInput } from '../schemas'

export interface BudgetServiceDeps {
  readonly items: BudgetItemRepository
  readonly clock: Clock
  readonly ids: IdGenerator
}

/** Casos de uso del presupuesto mensual (ingresos y gastos fijos). */
export class BudgetService {
  private readonly deps: BudgetServiceDeps

  constructor(deps: BudgetServiceDeps) {
    this.deps = deps
  }

  async create(input: BudgetItemInput): Promise<BudgetItem> {
    const data = parseInput(budgetItemInputSchema, input)
    const now = this.deps.clock.now().toISOString()
    const item: BudgetItem = { id: this.deps.ids.newId(), ...data, createdAt: now, updatedAt: now }
    assertValidBudgetItem(item)
    await this.deps.items.save(item)
    return item
  }

  async update(id: string, input: BudgetItemInput): Promise<BudgetItem> {
    const data = parseInput(budgetItemInputSchema, input)
    const existing = await this.deps.items.findById(id)
    if (!existing) throw new NotFoundError('El ítem ya no existe.')
    const item: BudgetItem = { ...existing, ...data, updatedAt: this.deps.clock.now().toISOString() }
    assertValidBudgetItem(item)
    await this.deps.items.save(item)
    return item
  }

  async remove(id: string): Promise<void> {
    const existing = await this.deps.items.findById(id)
    if (!existing) throw new NotFoundError('El ítem ya no existe.')
    await this.deps.items.remove(id)
  }
}
