import { Dexie, type EntityTable } from 'dexie'
import type { Settings } from '../../application/settings'
import type { BudgetItem } from '../../domain/budget'
import type { Debt } from '../../domain/debt'
import type { Payment } from '../../domain/payment'

export interface SettingsRecord {
  readonly key: 'app'
  readonly value: Settings
}

/** Base de datos local (IndexedDB) dentro del teléfono. Nada sale del dispositivo. */
export type LibreDatabase = Dexie & {
  debts: EntityTable<Debt, 'id'>
  payments: EntityTable<Payment, 'id'>
  budgetItems: EntityTable<BudgetItem, 'id'>
  settings: EntityTable<SettingsRecord, 'key'>
}

export const DEFAULT_DATABASE_NAME = 'libre-de-deudas'

export function createDatabase(name: string = DEFAULT_DATABASE_NAME): LibreDatabase {
  const db = new Dexie(name) as LibreDatabase
  // Versión 1 del esquema. Para cambios futuros se agrega version(2) con su
  // migración; nunca se edita una versión ya publicada.
  db.version(1).stores({
    debts: 'id',
    payments: 'id, debtId',
    budgetItems: 'id',
    settings: 'key',
  })
  return db
}
