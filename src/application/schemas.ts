/**
 * Validación de toda entrada que llega desde afuera (formularios y archivos
 * de respaldo). Nada se guarda sin pasar por estos esquemas.
 */
import { z } from 'zod'
import { BUDGET_ITEM_TYPES, MAX_BUDGET_NAME_LENGTH } from '../domain/budget'
import {
  DEBT_KINDS,
  MAX_DEBT_NAME_LENGTH,
  MAX_INSTALLMENTS,
  MAX_MONTHLY_RATE,
  MAX_SOURCE_REF_LENGTH,
  MAX_SOURCE_REFS,
  SOURCE_REF_PATTERN,
} from '../domain/debt'
import { isIsoDate } from '../domain/dates'
import { MAX_PESOS } from '../domain/money'
import { MAX_NOTE_LENGTH } from '../domain/payment'
import { PAYOFF_STRATEGIES } from '../domain/payoff/simulate'
import { ValidationError } from './errors'

/** Sin caracteres de control (saltos de línea, tabulaciones, etc.). */
const NO_CONTROL_CHARS = /^[^\p{Cc}]*$/u

const requiredText = (max: number, emptyMessage: string) =>
  z
    .string({ error: emptyMessage })
    .trim()
    .min(1, emptyMessage)
    .max(max, `Máximo ${String(max)} caracteres.`)
    .regex(NO_CONTROL_CHARS, 'Contiene caracteres no permitidos.')

const pesos = (label: string) =>
  z
    .number({ error: `${label}: ingresa un monto.` })
    .int(`${label}: el monto no lleva decimales.`)
    .min(0, `${label}: no puede ser negativo.`)
    .max(MAX_PESOS, `${label}: el monto es demasiado grande.`)

const positivePesos = (label: string) => pesos(label).min(1, `${label}: debe ser mayor que cero.`)

export const debtInputSchema = z.object({
  name: requiredText(MAX_DEBT_NAME_LENGTH, 'Escribe un nombre para la deuda.'),
  kind: z.enum(DEBT_KINDS, { error: 'Elige el tipo de deuda.' }),
  balance: positivePesos('Saldo'),
  monthlyRate: z
    .number({ error: 'Ingresa la tasa mensual.' })
    .min(0, 'La tasa no puede ser negativa.')
    .max(MAX_MONTHLY_RATE, 'La tasa mensual no puede superar 15 %. ¿Ingresaste la tasa anual?'),
  minimumPayment: positivePesos('Cuota'),
  dueDay: z
    .number({ error: 'Ingresa el día de vencimiento.' })
    .int('El día debe ser un número entero.')
    .min(1, 'El día debe estar entre 1 y 31.')
    .max(31, 'El día debe estar entre 1 y 31.'),
  remainingInstallments: z
    .number({ error: 'Cuotas restantes inválidas.' })
    .int('Las cuotas deben ser un número entero.')
    .min(1, 'Debe quedar al menos 1 cuota.')
    .max(MAX_INSTALLMENTS, `Máximo ${String(MAX_INSTALLMENTS)} cuotas.`)
    .nullable(),
})
export type DebtInput = z.infer<typeof debtInputSchema>

/** Al editar, el saldo se cambia con "Actualizar saldo" para no perder el historial. */
export const debtUpdateSchema = debtInputSchema.omit({ balance: true })
export type DebtUpdateInput = z.infer<typeof debtUpdateSchema>

export const balanceUpdateSchema = z.object({ balance: pesos('Saldo') })
export type BalanceUpdateInput = z.infer<typeof balanceUpdateSchema>

export const paymentInputSchema = z.object({
  debtId: z.string().min(1, 'Elige la deuda.'),
  amount: positivePesos('Pago'),
  date: z.string().refine(isIsoDate, 'La fecha no es válida.'),
  note: z
    .string()
    .trim()
    .max(MAX_NOTE_LENGTH, `Máximo ${String(MAX_NOTE_LENGTH)} caracteres.`)
    .regex(NO_CONTROL_CHARS, 'Contiene caracteres no permitidos.'),
})
export type PaymentInput = z.infer<typeof paymentInputSchema>

export const budgetItemInputSchema = z.object({
  type: z.enum(BUDGET_ITEM_TYPES, { error: 'Elige si es ingreso o gasto.' }),
  name: requiredText(MAX_BUDGET_NAME_LENGTH, 'Escribe un nombre.'),
  amount: positivePesos('Monto'),
})
export type BudgetItemInput = z.infer<typeof budgetItemInputSchema>

export const planPreferencesSchema = z.object({
  strategy: z.enum(PAYOFF_STRATEGIES, { error: 'Elige una estrategia.' }),
  extraMonthly: pesos('Abono extra'),
})

export const pinSchema = z.string().regex(/^\d{4,8}$/, 'El PIN debe tener entre 4 y 8 números.')

export const backupPasswordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(128, 'La contraseña es demasiado larga.')

// --- Registros completos (para importar respaldos, que son datos no confiables) ---

const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/)
const timestampSchema = z.iso.datetime()
const sourceRefSchema = z.string().min(1).max(MAX_SOURCE_REF_LENGTH).regex(SOURCE_REF_PATTERN)

const debtRecordSchema = z.strictObject({
  id: idSchema,
  name: requiredText(MAX_DEBT_NAME_LENGTH, 'Nombre vacío.'),
  kind: z.enum(DEBT_KINDS),
  balance: pesos('Saldo'),
  originalBalance: pesos('Saldo original'),
  monthlyRate: z.number().min(0).max(MAX_MONTHLY_RATE),
  minimumPayment: pesos('Cuota'),
  dueDay: z.number().int().min(1).max(31),
  remainingInstallments: z.number().int().min(1).max(MAX_INSTALLMENTS).nullable(),
  // Los respaldos de la versión 1 no traen este campo: se asume vacío.
  sourceRefs: z.array(sourceRefSchema).max(MAX_SOURCE_REFS).default([]),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

const paymentRecordSchema = z.strictObject({
  id: idSchema,
  debtId: idSchema,
  amount: positivePesos('Pago'),
  date: z.string().refine(isIsoDate),
  note: z.string().max(MAX_NOTE_LENGTH).regex(NO_CONTROL_CHARS),
  createdAt: timestampSchema,
})

const budgetItemRecordSchema = z.strictObject({
  id: idSchema,
  type: z.enum(BUDGET_ITEM_TYPES),
  name: requiredText(MAX_BUDGET_NAME_LENGTH, 'Nombre vacío.'),
  amount: pesos('Monto'),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

export const BACKUP_APP_ID = 'libre-de-deudas'
/** Versión actual del formato de respaldo. La 2 agrega las referencias a operaciones CMF. */
export const BACKUP_SCHEMA_VERSION = 2

export const backupDocumentSchema = z.strictObject({
  app: z.literal(BACKUP_APP_ID),
  // Se siguen aceptando respaldos de la versión 1 (compatibilidad hacia atrás).
  schemaVersion: z.union([z.literal(1), z.literal(BACKUP_SCHEMA_VERSION)]),
  exportedAt: timestampSchema,
  data: z.strictObject({
    debts: z.array(debtRecordSchema).max(500),
    payments: z.array(paymentRecordSchema).max(50_000),
    budgetItems: z.array(budgetItemRecordSchema).max(500),
    plan: z.strictObject({
      strategy: z.enum(PAYOFF_STRATEGIES),
      extraMonthly: pesos('Abono extra'),
    }),
  }),
})
export type BackupDocument = z.infer<typeof backupDocumentSchema>

export type ValidationOutcome<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly fieldErrors: Readonly<Record<string, string>> }

/** Valida sin lanzar: devuelve los datos limpios o el primer error de cada campo. */
export function validateInput<T>(schema: z.ZodType<T>, input: unknown): ValidationOutcome<T> {
  const result = schema.safeParse(input)
  if (result.success) return { ok: true, data: result.data }
  const fieldErrors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : 'form'
    fieldErrors[key] ??= issue.message
  }
  return { ok: false, fieldErrors }
}

/** Valida y devuelve los datos limpios, o lanza ValidationError con mensajes por campo. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const outcome = validateInput(schema, input)
  if (outcome.ok) return outcome.data
  throw new ValidationError(outcome.fieldErrors)
}
