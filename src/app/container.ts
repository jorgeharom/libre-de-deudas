/**
 * Raíz de composición: el único lugar donde se conectan los casos de uso con
 * sus implementaciones concretas (IndexedDB, Web Crypto, iCalendar).
 */
import type { Clock, DataStore, IdGenerator } from '../application/ports'
import { BackupService } from '../application/services/backupService'
import { BudgetService } from '../application/services/budgetService'
import { DebtImportService } from '../application/services/debtImportService'
import { DebtService } from '../application/services/debtService'
import { PaymentService } from '../application/services/paymentService'
import { PlanService } from '../application/services/planService'
import { ReminderService } from '../application/services/reminderService'
import { SecurityService } from '../application/services/securityService'
import { IcsCalendarSerializer } from '../infrastructure/calendar/icsCalendarSerializer'
import { WebCryptoBackupCipher } from '../infrastructure/crypto/webCryptoBackupCipher'
import { WebCryptoPinHasher } from '../infrastructure/crypto/webCryptoPinHasher'
import { createDatabase, type LibreDatabase } from '../infrastructure/db/database'
import { CmfDebtReportCsvParser } from '../infrastructure/import/cmfDebtReportCsvParser'
import {
  DexieBudgetItemRepository,
  DexieDataStore,
  DexieDebtRepository,
  DexiePaymentRepository,
  DexieSettingsRepository,
  DexieTransactionRunner,
} from '../infrastructure/db/dexieRepositories'
import { CryptoIdGenerator, SystemClock } from '../infrastructure/system'

export interface AppContainer {
  readonly store: DataStore
  readonly clock: Clock
  readonly debts: DebtService
  readonly debtImport: DebtImportService
  readonly payments: PaymentService
  readonly budget: BudgetService
  readonly plan: PlanService
  readonly reminders: ReminderService
  readonly backup: BackupService
  readonly security: SecurityService
}

export interface ContainerOptions {
  readonly db?: LibreDatabase
  readonly clock?: Clock
  readonly ids?: IdGenerator
  /** Permite bajar las iteraciones de PBKDF2 en pruebas. */
  readonly cryptoIterations?: number
}

export function createContainer(options: ContainerOptions = {}): AppContainer {
  const db = options.db ?? createDatabase()
  const clock = options.clock ?? new SystemClock()
  const ids = options.ids ?? new CryptoIdGenerator()

  const debtRepository = new DexieDebtRepository(db)
  const paymentRepository = new DexiePaymentRepository(db)
  const budgetRepository = new DexieBudgetItemRepository(db)
  const settingsRepository = new DexieSettingsRepository(db)
  const transactions = new DexieTransactionRunner(db)
  const store = new DexieDataStore(db)

  return {
    store,
    clock,
    debts: new DebtService({ debts: debtRepository, payments: paymentRepository, transactions, clock, ids }),
    debtImport: new DebtImportService({
      debts: debtRepository,
      parser: new CmfDebtReportCsvParser(),
      transactions,
      clock,
      ids,
    }),
    payments: new PaymentService({ debts: debtRepository, payments: paymentRepository, transactions, clock, ids }),
    budget: new BudgetService({ items: budgetRepository, clock, ids }),
    plan: new PlanService(settingsRepository),
    reminders: new ReminderService({ clock, serializer: new IcsCalendarSerializer() }),
    backup: new BackupService({
      store,
      settings: settingsRepository,
      cipher: new WebCryptoBackupCipher(options.cryptoIterations),
      clock,
    }),
    security: new SecurityService({
      settings: settingsRepository,
      hasher: new WebCryptoPinHasher(options.cryptoIterations),
      clock,
    }),
  }
}
