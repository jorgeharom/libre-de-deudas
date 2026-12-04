import { z } from 'zod'
import { assertValidBudgetItem, type BudgetItem } from '../../domain/budget'
import { toIsoDate } from '../../domain/dates'
import { assertValidDebt, type Debt } from '../../domain/debt'
import { assertValidPayment, type Payment } from '../../domain/payment'
import { BackupError } from '../errors'
import type { BackupCipher, Clock, DataStore, GeneratedFile, SettingsRepository } from '../ports'
import { todayFrom } from '../ports'
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  backupDocumentSchema,
  backupPasswordSchema,
  parseInput,
  type BackupDocument,
} from '../schemas'

/** Tope de tamaño para no colgar el teléfono con un archivo enorme o malicioso. */
export const MAX_BACKUP_CHARS = 20_000_000

export interface BackupServiceDeps {
  readonly store: DataStore
  readonly settings: SettingsRepository
  readonly cipher: BackupCipher
  readonly clock: Clock
}

export interface ImportSummary {
  readonly debts: number
  readonly payments: number
  readonly budgetItems: number
}

/**
 * Respaldo cifrado de todos los datos. El PIN no se incluye: cada teléfono
 * mantiene el suyo.
 */
export class BackupService {
  private readonly deps: BackupServiceDeps

  constructor(deps: BackupServiceDeps) {
    this.deps = deps
  }

  async exportBackup(password: string): Promise<GeneratedFile> {
    parseInput(z.object({ password: backupPasswordSchema }), { password })
    const now = this.deps.clock.now()
    const data = await this.deps.store.readAll()
    const document: BackupDocument = {
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      data: {
        debts: data.debts.map((debt) => ({ ...debt, sourceRefs: [...debt.sourceRefs] })),
        payments: [...data.payments],
        budgetItems: [...data.budgetItems],
        plan: { strategy: data.settings.strategy, extraMonthly: data.settings.extraMonthly },
      },
    }
    const content = await this.deps.cipher.encrypt(JSON.stringify(document), password)
    return {
      filename: `libre-de-deudas-respaldo-${toIsoDate(todayFrom(this.deps.clock))}.json`,
      mimeType: 'application/json',
      content,
    }
  }

  /** Registra la fecha del respaldo, una vez que la persona guardó el archivo. */
  async markBackupCompleted(): Promise<void> {
    const settings = await this.deps.settings.load()
    await this.deps.settings.save({ ...settings, lastBackupAt: this.deps.clock.now().toISOString() })
  }

  /** Reemplaza todos los datos por los del respaldo. Valida todo antes de tocar nada. */
  async importBackup(content: string, password: string): Promise<ImportSummary> {
    if (content.length > MAX_BACKUP_CHARS) throw new BackupError('El archivo es demasiado grande para ser un respaldo.')
    if (password.length === 0) throw new BackupError('Ingresa la contraseña del respaldo.')

    const plaintext = await this.deps.cipher.decrypt(content, password)
    const document = parseDocument(plaintext)
    const { debts, payments, budgetItems, plan } = document.data
    assertConsistent(debts, payments, budgetItems)

    const current = await this.deps.store.readAll()
    await this.deps.store.replaceAll({
      debts,
      payments,
      budgetItems,
      settings: { ...current.settings, ...plan },
    })
    return { debts: debts.length, payments: payments.length, budgetItems: budgetItems.length }
  }
}

function parseDocument(plaintext: string): BackupDocument {
  let json: unknown
  try {
    json = JSON.parse(plaintext)
  } catch {
    throw new BackupError('El respaldo está dañado.')
  }
  const result = backupDocumentSchema.safeParse(json)
  if (!result.success) throw new BackupError('El archivo no es un respaldo válido de Libre de Deudas.')
  return result.data
}

function assertConsistent(debts: readonly Debt[], payments: readonly Payment[], items: readonly BudgetItem[]): void {
  try {
    debts.forEach(assertValidDebt)
    payments.forEach(assertValidPayment)
    items.forEach(assertValidBudgetItem)
  } catch {
    throw new BackupError('El respaldo contiene datos inválidos.')
  }
  const debtIds = new Set(debts.map((debt) => debt.id))
  const unique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length
  if (
    debtIds.size !== debts.length ||
    !unique(payments.map((payment) => payment.id)) ||
    !unique(items.map((item) => item.id))
  ) {
    throw new BackupError('El respaldo tiene registros duplicados.')
  }
  if (payments.some((payment) => !debtIds.has(payment.debtId))) {
    throw new BackupError('El respaldo tiene pagos de deudas que no existen.')
  }
}
