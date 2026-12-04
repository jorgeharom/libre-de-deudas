/**
 * Implementaciones en memoria de los puertos, solo para pruebas.
 * No se importan desde el código de la app.
 */
import type { BudgetItem } from '../../domain/budget'
import type { Debt } from '../../domain/debt'
import type { Payment } from '../../domain/payment'
import type {
  AppData,
  BudgetItemRepository,
  Clock,
  DataStore,
  DebtRepository,
  IdGenerator,
  PaymentRepository,
  SettingsRepository,
  TransactionRunner,
} from '../ports'
import { DEFAULT_SETTINGS, type Settings } from '../settings'

export class InMemoryState {
  debts = new Map<string, Debt>()
  payments = new Map<string, Payment>()
  budgetItems = new Map<string, BudgetItem>()
  settings: Settings = DEFAULT_SETTINGS
}

export class InMemoryDebtRepository implements DebtRepository {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  list(): Promise<Debt[]> {
    return Promise.resolve([...this.state.debts.values()])
  }
  findById(id: string): Promise<Debt | undefined> {
    return Promise.resolve(this.state.debts.get(id))
  }
  save(debt: Debt): Promise<void> {
    this.state.debts.set(debt.id, debt)
    return Promise.resolve()
  }
  remove(id: string): Promise<void> {
    this.state.debts.delete(id)
    return Promise.resolve()
  }
}

export class InMemoryPaymentRepository implements PaymentRepository {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  list(): Promise<Payment[]> {
    return Promise.resolve([...this.state.payments.values()])
  }
  listByDebt(debtId: string): Promise<Payment[]> {
    return Promise.resolve([...this.state.payments.values()].filter((payment) => payment.debtId === debtId))
  }
  findById(id: string): Promise<Payment | undefined> {
    return Promise.resolve(this.state.payments.get(id))
  }
  save(payment: Payment): Promise<void> {
    this.state.payments.set(payment.id, payment)
    return Promise.resolve()
  }
  remove(id: string): Promise<void> {
    this.state.payments.delete(id)
    return Promise.resolve()
  }
  removeByDebt(debtId: string): Promise<void> {
    for (const [id, payment] of this.state.payments) if (payment.debtId === debtId) this.state.payments.delete(id)
    return Promise.resolve()
  }
}

export class InMemoryBudgetItemRepository implements BudgetItemRepository {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  list(): Promise<BudgetItem[]> {
    return Promise.resolve([...this.state.budgetItems.values()])
  }
  findById(id: string): Promise<BudgetItem | undefined> {
    return Promise.resolve(this.state.budgetItems.get(id))
  }
  save(item: BudgetItem): Promise<void> {
    this.state.budgetItems.set(item.id, item)
    return Promise.resolve()
  }
  remove(id: string): Promise<void> {
    this.state.budgetItems.delete(id)
    return Promise.resolve()
  }
}

export class InMemorySettingsRepository implements SettingsRepository {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  load(): Promise<Settings> {
    return Promise.resolve(this.state.settings)
  }
  save(settings: Settings): Promise<void> {
    this.state.settings = settings
    return Promise.resolve()
  }
}

/** Transacción en memoria: si el trabajo falla, restaura una copia del estado. */
export class InMemoryTransactionRunner implements TransactionRunner {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  async run<T>(work: () => Promise<T>): Promise<T> {
    const backup = {
      debts: new Map(this.state.debts),
      payments: new Map(this.state.payments),
      budgetItems: new Map(this.state.budgetItems),
      settings: this.state.settings,
    }
    try {
      return await work()
    } catch (error) {
      Object.assign(this.state, backup)
      throw error
    }
  }
}

export class InMemoryDataStore implements DataStore {
  private readonly state: InMemoryState
  constructor(state: InMemoryState) {
    this.state = state
  }
  readAll(): Promise<AppData> {
    return Promise.resolve({
      debts: [...this.state.debts.values()],
      payments: [...this.state.payments.values()],
      budgetItems: [...this.state.budgetItems.values()],
      settings: this.state.settings,
    })
  }
  replaceAll(data: AppData): Promise<void> {
    this.state.debts = new Map(data.debts.map((debt) => [debt.id, debt]))
    this.state.payments = new Map(data.payments.map((payment) => [payment.id, payment]))
    this.state.budgetItems = new Map(data.budgetItems.map((item) => [item.id, item]))
    this.state.settings = data.settings
    return Promise.resolve()
  }
}

export class FixedClock implements Clock {
  private current: Date
  constructor(iso: string) {
    this.current = new Date(iso)
  }
  now(): Date {
    return new Date(this.current.getTime())
  }
  advanceSeconds(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000)
  }
}

export class SequentialIds implements IdGenerator {
  private counter = 0
  newId(): string {
    this.counter += 1
    return `id-${String(this.counter)}`
  }
}
