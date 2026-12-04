import type {
  AppData,
  BudgetItemRepository,
  DataStore,
  DebtRepository,
  PaymentRepository,
  SettingsRepository,
  TransactionRunner,
} from '../../application/ports'
import { DEFAULT_SETTINGS, type Settings } from '../../application/settings'
import type { BudgetItem } from '../../domain/budget'
import type { Debt } from '../../domain/debt'
import type { Payment } from '../../domain/payment'
import type { LibreDatabase } from './database'

const SETTINGS_KEY = 'app'

export class DexieDebtRepository implements DebtRepository {
  private readonly db: LibreDatabase
  constructor(db: LibreDatabase) {
    this.db = db
  }
  list(): Promise<Debt[]> {
    return this.db.debts.toArray()
  }
  findById(id: string): Promise<Debt | undefined> {
    return this.db.debts.get(id)
  }
  async save(debt: Debt): Promise<void> {
    await this.db.debts.put(debt)
  }
  async remove(id: string): Promise<void> {
    await this.db.debts.delete(id)
  }
}

export class DexiePaymentRepository implements PaymentRepository {
  private readonly db: LibreDatabase
  constructor(db: LibreDatabase) {
    this.db = db
  }
  list(): Promise<Payment[]> {
    return this.db.payments.toArray()
  }
  listByDebt(debtId: string): Promise<Payment[]> {
    return this.db.payments.where('debtId').equals(debtId).toArray()
  }
  findById(id: string): Promise<Payment | undefined> {
    return this.db.payments.get(id)
  }
  async save(payment: Payment): Promise<void> {
    await this.db.payments.put(payment)
  }
  async remove(id: string): Promise<void> {
    await this.db.payments.delete(id)
  }
  async removeByDebt(debtId: string): Promise<void> {
    await this.db.payments.where('debtId').equals(debtId).delete()
  }
}

export class DexieBudgetItemRepository implements BudgetItemRepository {
  private readonly db: LibreDatabase
  constructor(db: LibreDatabase) {
    this.db = db
  }
  list(): Promise<BudgetItem[]> {
    return this.db.budgetItems.toArray()
  }
  findById(id: string): Promise<BudgetItem | undefined> {
    return this.db.budgetItems.get(id)
  }
  async save(item: BudgetItem): Promise<void> {
    await this.db.budgetItems.put(item)
  }
  async remove(id: string): Promise<void> {
    await this.db.budgetItems.delete(id)
  }
}

export class DexieSettingsRepository implements SettingsRepository {
  private readonly db: LibreDatabase
  constructor(db: LibreDatabase) {
    this.db = db
  }
  async load(): Promise<Settings> {
    const record = await this.db.settings.get(SETTINGS_KEY)
    // Se combinan con los valores por defecto por si una versión nueva agrega campos.
    return { ...DEFAULT_SETTINGS, ...record?.value }
  }
  async save(settings: Settings): Promise<void> {
    await this.db.settings.put({ key: SETTINGS_KEY, value: settings })
  }
}

/** Agrupa operaciones en una transacción de IndexedDB: o se guardan todas o ninguna. */
export class DexieTransactionRunner implements TransactionRunner {
  private readonly db: LibreDatabase
  constructor(db: LibreDatabase) {
    this.db = db
  }
  run<T>(work: () => Promise<T>): Promise<T> {
    const { debts, payments, budgetItems, settings } = this.db
    return this.db.transaction('rw', [debts, payments, budgetItems, settings], work)
  }
}

export class DexieDataStore implements DataStore {
  private readonly db: LibreDatabase
  private readonly settingsRepository: DexieSettingsRepository
  constructor(db: LibreDatabase) {
    this.db = db
    this.settingsRepository = new DexieSettingsRepository(db)
  }

  async readAll(): Promise<AppData> {
    const { debts, payments, budgetItems, settings } = this.db
    return this.db.transaction('r', [debts, payments, budgetItems, settings], async () => ({
      debts: await debts.toArray(),
      payments: await payments.toArray(),
      budgetItems: await budgetItems.toArray(),
      settings: await this.settingsRepository.load(),
    }))
  }

  async replaceAll(data: AppData): Promise<void> {
    const { debts, payments, budgetItems, settings } = this.db
    await this.db.transaction('rw', [debts, payments, budgetItems, settings], async () => {
      await debts.clear()
      await payments.clear()
      await budgetItems.clear()
      await debts.bulkPut([...data.debts])
      await payments.bulkPut([...data.payments])
      await budgetItems.bulkPut([...data.budgetItems])
      await this.settingsRepository.save(data.settings)
    })
  }
}
