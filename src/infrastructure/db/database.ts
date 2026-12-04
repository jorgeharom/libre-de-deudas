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
  // Cada cambio de esquema agrega una versión nueva con su migración;
  // nunca se edita una versión ya publicada.
  db.version(1).stores({
    debts: 'id',
    payments: 'id, debtId',
    budgetItems: 'id',
    settings: 'key',
  })
  // Versión 2: las deudas guardan las referencias a operaciones del informe CMF.
  db.version(2)
    .stores({
      debts: 'id',
      payments: 'id, debtId',
      budgetItems: 'id',
      settings: 'key',
    })
    .upgrade(async (transaction) => {
      await transaction
        .table<{ sourceRefs?: unknown }>('debts')
        .toCollection()
        .modify((debt) => {
          if (!Array.isArray(debt.sourceRefs)) debt.sourceRefs = []
        })
    })
  return db
}
