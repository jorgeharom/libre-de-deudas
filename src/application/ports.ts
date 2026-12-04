/**
 * Puertos (interfaces) que la capa de aplicación necesita del mundo exterior.
 * La infraestructura los implementa; así los casos de uso no dependen de
 * IndexedDB, Web Crypto ni del navegador, y se pueden probar en aislamiento.
 */
import type { BudgetItem } from '../domain/budget'
import type { CalendarDate } from '../domain/dates'
import type { Debt, DebtKind } from '../domain/debt'
import type { Pesos } from '../domain/money'
import type { Payment } from '../domain/payment'
import type { PinHash, Settings } from './settings'

export interface DebtRepository {
  list(): Promise<Debt[]>
  findById(id: string): Promise<Debt | undefined>
  save(debt: Debt): Promise<void>
  remove(id: string): Promise<void>
}

export interface PaymentRepository {
  list(): Promise<Payment[]>
  listByDebt(debtId: string): Promise<Payment[]>
  findById(id: string): Promise<Payment | undefined>
  save(payment: Payment): Promise<void>
  remove(id: string): Promise<void>
  removeByDebt(debtId: string): Promise<void>
}

export interface BudgetItemRepository {
  list(): Promise<BudgetItem[]>
  findById(id: string): Promise<BudgetItem | undefined>
  save(item: BudgetItem): Promise<void>
  remove(id: string): Promise<void>
}

export interface SettingsRepository {
  load(): Promise<Settings>
  save(settings: Settings): Promise<void>
}

/** Todos los datos de la app, para respaldo y para cargar la interfaz. */
export interface AppData {
  readonly debts: readonly Debt[]
  readonly payments: readonly Payment[]
  readonly budgetItems: readonly BudgetItem[]
  readonly settings: Settings
}

export interface DataStore {
  readAll(): Promise<AppData>
  /** Reemplaza todo en una sola transacción (o no cambia nada si falla). */
  replaceAll(data: AppData): Promise<void>
}

/** Ejecuta varias operaciones de repositorio de forma atómica. */
export interface TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T>
}

export interface Clock {
  now(): Date
}

export interface IdGenerator {
  newId(): string
}

export interface BackupCipher {
  encrypt(plaintext: string, password: string): Promise<string>
  /** Lanza BackupError si la contraseña es incorrecta o el archivo está dañado. */
  decrypt(payload: string, password: string): Promise<string>
}

export interface PinHasher {
  hash(pin: string): Promise<PinHash>
  verify(pin: string, stored: PinHash): Promise<boolean>
}

export interface ReminderEvent {
  /** Identificador estable: reimportar actualiza en vez de duplicar (si el calendario lo soporta). */
  readonly uid: string
  readonly date: CalendarDate
  readonly title: string
  readonly description: string
}

/** Operación de crédito tal como viene en un informe de deudas. */
export interface ReportedOperation {
  /** Código de la operación (identifica la deuda entre un informe y otro). */
  readonly reference: string
  readonly institution: string
  /** Tipo de crédito como lo escribe el informe, p. ej. "Tarjeta de crédito". */
  readonly creditType: string
  readonly kind: DebtKind
  readonly currentAmount: Pesos
  /** "Carga financiera": lo que corresponde pagar en el mes según el calendario de pago. */
  readonly monthlyCharge: Pesos
  readonly finalDueDate: CalendarDate | null
  /** Suma de los montos en mora. */
  readonly overdueAmount: Pesos
}

export interface DebtReport {
  readonly reportDate: CalendarDate
  readonly operations: readonly ReportedOperation[]
}

/** Lee el contenido de un informe de deudas. Lanza ImportFileError si el formato no calza. */
export interface DebtReportParser {
  parse(content: string): DebtReport
}

export interface CalendarSerializer {
  serialize(events: readonly ReminderEvent[], generatedAt: Date): string
}

/** Archivo generado para descargar o compartir. */
export interface GeneratedFile {
  readonly filename: string
  readonly mimeType: string
  readonly content: string
}

/** Fecha local de hoy según el reloj. */
export function todayFrom(clock: Clock): CalendarDate {
  const now = clock.now()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}
