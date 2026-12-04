import { beforeEach, describe, expect, it } from 'vitest'
import { BackupError, NotFoundError, PinLockedError, ValidationError } from '../errors'
import type { BackupCipher, PinHasher } from '../ports'
import type { DebtInput } from '../schemas'
import type { PinHash } from '../settings'
import {
  FixedClock,
  InMemoryBudgetItemRepository,
  InMemoryDataStore,
  InMemoryDebtRepository,
  InMemoryPaymentRepository,
  InMemorySettingsRepository,
  InMemoryState,
  InMemoryTransactionRunner,
  SequentialIds,
} from '../testing/inMemory'
import { BackupService } from './backupService'
import { BudgetService } from './budgetService'
import { DebtService } from './debtService'
import { PaymentService } from './paymentService'
import { buildPlanComparison, PlanService } from './planService'
import { buildReminderEvents } from './reminderService'
import { lockDurationSeconds, SecurityService } from './securityService'

const tarjeta: DebtInput = {
  name: 'Tarjeta Banco',
  kind: 'tarjeta',
  balance: 800_000,
  monthlyRate: 0.028,
  minimumPayment: 60_000,
  dueDay: 5,
  remainingInstallments: null,
}

function setup() {
  const state = new InMemoryState()
  const clock = new FixedClock('2026-12-04T15:00:00.000Z')
  const ids = new SequentialIds()
  const debts = new InMemoryDebtRepository(state)
  const payments = new InMemoryPaymentRepository(state)
  const transactions = new InMemoryTransactionRunner(state)
  const settings = new InMemorySettingsRepository(state)
  return {
    state,
    clock,
    debtService: new DebtService({ debts, payments, transactions, clock, ids }),
    paymentService: new PaymentService({ debts, payments, transactions, clock, ids }),
    budgetService: new BudgetService({ items: new InMemoryBudgetItemRepository(state), clock, ids }),
    planService: new PlanService(settings),
    settings,
  }
}

describe('DebtService', () => {
  it('registra una deuda con su saldo original y fechas', async () => {
    const { debtService, state } = setup()
    const debt = await debtService.create({ ...tarjeta, name: '  Tarjeta Banco  ' })
    expect(debt).toMatchObject({ id: 'id-1', name: 'Tarjeta Banco', originalBalance: 800_000 })
    expect(debt.createdAt).toBe('2026-12-04T15:00:00.000Z')
    expect(state.debts.get('id-1')).toEqual(debt)
  })

  it('rechaza datos inválidos con mensajes por campo', async () => {
    const { debtService, state } = setup()
    const attempt = debtService.create({ ...tarjeta, name: '', monthlyRate: 0.3, balance: 10.5 })
    await expect(attempt).rejects.toBeInstanceOf(ValidationError)
    const error = (await attempt.catch((e: unknown) => e)) as ValidationError
    expect(Object.keys(error.fieldErrors).sort()).toEqual(['balance', 'monthlyRate', 'name'])
    expect(state.debts.size).toBe(0)
  })

  it('rechaza nombres con caracteres de control', async () => {
    const { debtService } = setup()
    await expect(debtService.create({ ...tarjeta, name: 'Hola\nmundo' })).rejects.toBeInstanceOf(ValidationError)
  })

  it('edita sin tocar el saldo y actualiza el saldo por separado', async () => {
    const { debtService } = setup()
    const debt = await debtService.create(tarjeta)
    const { balance, ...rest } = tarjeta
    const edited = await debtService.update(debt.id, { ...rest, dueDay: 20 })
    expect(edited).toMatchObject({ dueDay: 20, balance: 800_000 })
    const updated = await debtService.updateBalance(debt.id, { balance: 815_000 })
    expect(updated).toMatchObject({ balance: 815_000, originalBalance: 800_000 })
    await expect(debtService.update('no-existe', rest)).rejects.toBeInstanceOf(NotFoundError)
  })

  it('al eliminar una deuda elimina también sus pagos', async () => {
    const { debtService, paymentService, state } = setup()
    const debt = await debtService.create(tarjeta)
    await paymentService.register({ debtId: debt.id, amount: 60_000, date: '2026-12-04', note: '' })
    await debtService.remove(debt.id)
    expect(state.debts.size).toBe(0)
    expect(state.payments.size).toBe(0)
  })
})

describe('PaymentService', () => {
  it('registrar un pago descuenta el saldo', async () => {
    const { debtService, paymentService, state } = setup()
    const debt = await debtService.create(tarjeta)
    const payment = await paymentService.register({ debtId: debt.id, amount: 100_000, date: '2026-12-04', note: 'Pago web' })
    expect(state.debts.get(debt.id)?.balance).toBe(700_000)
    expect(state.payments.get(payment.id)).toMatchObject({ amount: 100_000, note: 'Pago web' })
  })

  it('no permite pagar más que el saldo ni deja cambios a medias', async () => {
    const { debtService, paymentService, state } = setup()
    const debt = await debtService.create(tarjeta)
    await expect(
      paymentService.register({ debtId: debt.id, amount: 900_000, date: '2026-12-04', note: '' }),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(
      paymentService.register({ debtId: debt.id, amount: 1000, date: '2026-02-30', note: '' }),
    ).rejects.toBeInstanceOf(ValidationError)
    expect(state.debts.get(debt.id)?.balance).toBe(800_000)
    expect(state.payments.size).toBe(0)
  })

  it('borrar un pago devuelve el monto al saldo', async () => {
    const { debtService, paymentService, state } = setup()
    const debt = await debtService.create(tarjeta)
    const payment = await paymentService.register({ debtId: debt.id, amount: 50_000, date: '2026-12-04', note: '' })
    await paymentService.remove(payment.id)
    expect(state.debts.get(debt.id)?.balance).toBe(800_000)
    expect(state.payments.size).toBe(0)
  })
})

describe('BudgetService', () => {
  it('crea, edita y elimina ítems', async () => {
    const { budgetService, state } = setup()
    const item = await budgetService.create({ type: 'ingreso', name: 'Sueldo', amount: 1_300_000 })
    await budgetService.update(item.id, { type: 'ingreso', name: 'Sueldo líquido', amount: 1_350_000 })
    expect(state.budgetItems.get(item.id)).toMatchObject({ name: 'Sueldo líquido', amount: 1_350_000 })
    await budgetService.remove(item.id)
    expect(state.budgetItems.size).toBe(0)
    await expect(budgetService.create({ type: 'gasto', name: 'Arriendo', amount: 0 })).rejects.toBeInstanceOf(
      ValidationError,
    )
  })
})

describe('PlanService', () => {
  it('guarda la estrategia y el abono extra', async () => {
    const { planService, state } = setup()
    await planService.savePreferences({ strategy: 'snowball', extraMonthly: 50_000 })
    expect(state.settings).toMatchObject({ strategy: 'snowball', extraMonthly: 50_000 })
    await expect(planService.savePreferences({ strategy: 'snowball', extraMonthly: -1 })).rejects.toBeInstanceOf(
      ValidationError,
    )
  })

  it('compara estrategias y calcula el ahorro frente a pagar solo mínimos', async () => {
    const { debtService } = setup()
    const a = await debtService.create(tarjeta)
    const b = await debtService.create({ ...tarjeta, name: 'Consumo', kind: 'consumo', balance: 300_000, monthlyRate: 0.015, minimumPayment: 30_000 })
    const plan = buildPlanComparison([a, b], { strategy: 'avalanche', extraMonthly: 40_000 }, { year: 2026, month: 12, day: 4 })
    expect(plan.chosen).toBe(plan.avalanche)
    expect(plan.chosen.status).toBe('paid-off')
    expect(plan.chosen.priority[0]).toBe(a.id) // la tasa más alta primero
    expect(plan.interestSaved).toBeGreaterThan(0)
    expect(plan.monthsSaved).toBeGreaterThan(0)
    expect(plan.debtFreeMonth).not.toBeNull()
    expect(plan.avalanche.totalInterest).toBeLessThanOrEqual(plan.snowball.totalInterest)
  })
})

describe('buildReminderEvents', () => {
  it('genera 12 vencimientos futuros por deuda vigente', async () => {
    const { debtService } = setup()
    const vigente = await debtService.create({ ...tarjeta, dueDay: 31 })
    const pagada = await debtService.create({ ...tarjeta, name: 'Pagada' })
    const events = buildReminderEvents([vigente, { ...pagada, balance: 0 }], { year: 2026, month: 12, day: 4 })
    expect(events).toHaveLength(12)
    expect(events[0]?.date).toEqual({ year: 2026, month: 12, day: 31 })
    expect(events[2]?.date).toEqual({ year: 2027, month: 2, day: 28 }) // febrero no tiene 31
    expect(events[0]?.description).toContain('$60.000')
    expect(events[0]?.description).not.toContain('800') // no expone el saldo
  })

  it('salta el vencimiento de este mes si ya pasó', async () => {
    const { debtService } = setup()
    const debt = await debtService.create({ ...tarjeta, dueDay: 2 })
    const events = buildReminderEvents([debt], { year: 2026, month: 12, day: 4 })
    expect(events[0]?.date).toEqual({ year: 2027, month: 1, day: 2 })
    expect(events).toHaveLength(12)
  })
})

describe('SecurityService', () => {
  /** Hasher falso y rápido: las pruebas de criptografía real están en infraestructura. */
  const fakeHasher: PinHasher = {
    hash: (pin) => Promise.resolve({ algorithm: 'PBKDF2-SHA256', iterations: 1, salt: 'c2Fs', hash: btoa(pin) }),
    verify: (pin, stored: PinHash) => Promise.resolve(btoa(pin) === stored.hash),
  }

  let service: SecurityService
  let clock: FixedClock
  let state: InMemoryState

  beforeEach(() => {
    state = new InMemoryState()
    clock = new FixedClock('2026-12-04T15:00:00.000Z')
    service = new SecurityService({ settings: new InMemorySettingsRepository(state), hasher: fakeHasher, clock })
  })

  it('sin PIN la app está abierta', async () => {
    expect(await service.isPinEnabled()).toBe(false)
    expect(await service.verifyPin('cualquier')).toBe(true)
  })

  it('activa, verifica, cambia y desactiva el PIN', async () => {
    await expect(service.enablePin('12a4')).rejects.toBeInstanceOf(ValidationError)
    await service.enablePin('2580')
    expect(await service.isPinEnabled()).toBe(true)
    expect(await service.verifyPin('2580')).toBe(true)
    expect(await service.verifyPin('0000')).toBe(false)
    await expect(service.changePin('0000', '1470')).rejects.toBeInstanceOf(ValidationError)
    await service.changePin('2580', '147036')
    expect(await service.verifyPin('147036')).toBe(true)
    await service.disablePin('147036')
    expect(await service.isPinEnabled()).toBe(false)
  })

  it('bloquea tras 5 intentos fallidos y el bloqueo sobrevive al reinicio', async () => {
    await service.enablePin('2580')
    for (let i = 0; i < 5; i++) expect(await service.verifyPin('0000')).toBe(false)
    await expect(service.verifyPin('2580')).rejects.toBeInstanceOf(PinLockedError)
    clock.advanceSeconds(31)
    expect(await service.verifyPin('2580')).toBe(true)
    expect(state.settings.failedPinAttempts).toBe(0)
  })

  it('las esperas crecen y tienen tope', () => {
    expect(lockDurationSeconds(4)).toBe(0)
    expect(lockDurationSeconds(5)).toBe(30)
    expect(lockDurationSeconds(6)).toBe(60)
    expect(lockDurationSeconds(50)).toBe(900)
  })
})

describe('BackupService', () => {
  /** Cifrado falso (base64) para probar la lógica; el cifrado real se prueba en infraestructura. */
  const fakeCipher: BackupCipher = {
    encrypt: (plaintext, password) => Promise.resolve(JSON.stringify({ password, plaintext })),
    decrypt: (payload, password) => {
      const parsed = JSON.parse(payload) as { password: string; plaintext: string }
      return parsed.password === password ? Promise.resolve(parsed.plaintext) : Promise.reject(new BackupError('mal'))
    },
  }

  async function seeded() {
    const ctx = setup()
    const debt = await ctx.debtService.create(tarjeta)
    await ctx.paymentService.register({ debtId: debt.id, amount: 60_000, date: '2026-12-04', note: '' })
    await ctx.budgetService.create({ type: 'ingreso', name: 'Sueldo', amount: 1_300_000 })
    await ctx.planService.savePreferences({ strategy: 'snowball', extraMonthly: 25_000 })
    const backup = backupServiceFor(ctx.state, ctx.clock)
    return { ...ctx, backup }
  }

  function backupServiceFor(state: InMemoryState, clock: FixedClock): BackupService {
    return new BackupService({
      store: new InMemoryDataStore(state),
      settings: new InMemorySettingsRepository(state),
      cipher: fakeCipher,
      clock,
    })
  }

  it('exporta e importa todos los datos, sin incluir el PIN', async () => {
    const { backup, state } = await seeded()
    state.settings = { ...state.settings, pin: { algorithm: 'PBKDF2-SHA256', iterations: 1, salt: 'a', hash: 'b' } }
    const file = await backup.exportBackup('clave-segura-1')
    expect(file.filename).toBe('libre-de-deudas-respaldo-2026-12-04.json')
    expect(file.content).not.toContain('PBKDF2')
    // La fecha del respaldo se registra solo cuando la persona guardó el archivo.
    expect(state.settings.lastBackupAt).toBeNull()
    await backup.markBackupCompleted()
    expect(state.settings.lastBackupAt).toBe('2026-12-04T15:00:00.000Z')

    const target = setup()
    const restore = backupServiceFor(target.state, target.clock)
    const summary = await restore.importBackup(file.content, 'clave-segura-1')
    expect(summary).toEqual({ debts: 1, payments: 1, budgetItems: 1 })
    expect([...target.state.debts.values()][0]?.balance).toBe(740_000)
    expect(target.state.settings).toMatchObject({ strategy: 'snowball', extraMonthly: 25_000, pin: null })
  })

  it('exige una contraseña de al menos 8 caracteres', async () => {
    const { backup } = await seeded()
    await expect(backup.exportBackup('corta')).rejects.toBeInstanceOf(ValidationError)
  })

  it('rechaza respaldos manipulados sin tocar los datos actuales', async () => {
    const { backup, state } = await seeded()
    const before = [...state.debts.values()]
    const evil = (data: unknown) => JSON.stringify({ password: 'x', plaintext: JSON.stringify(data) })
    const valid = JSON.parse((JSON.parse((await backup.exportBackup('clave-segura-1')).content) as { plaintext: string }).plaintext) as {
      data: { payments: { debtId: string }[]; debts: { name: string; balance: number }[] }
    }

    const orphanPayment = structuredClone(valid)
    if (orphanPayment.data.payments[0]) orphanPayment.data.payments[0].debtId = 'no-existe'
    await expect(backup.importBackup(evil(orphanPayment), 'x')).rejects.toBeInstanceOf(BackupError)

    const negative = structuredClone(valid)
    if (negative.data.debts[0]) negative.data.debts[0].balance = -5
    await expect(backup.importBackup(evil(negative), 'x')).rejects.toBeInstanceOf(BackupError)

    const extraField = { ...structuredClone(valid), injected: '<script>' }
    await expect(backup.importBackup(evil(extraField), 'x')).rejects.toBeInstanceOf(BackupError)

    await expect(backup.importBackup('no es json', 'x')).rejects.toThrow()
    await expect(backup.importBackup('x'.repeat(20_000_001), 'x')).rejects.toBeInstanceOf(BackupError)
    expect([...state.debts.values()]).toEqual(before)
  })
})
