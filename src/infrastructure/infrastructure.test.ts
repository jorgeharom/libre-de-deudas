import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createContainer } from '../app/container'
import { BackupError } from '../application/errors'
import { FixedClock, SequentialIds } from '../application/testing/inMemory'
import { escapeText, foldLine, IcsCalendarSerializer } from './calendar/icsCalendarSerializer'
import { base64ToBytes, bytesToBase64, constantTimeEqual } from './crypto/encoding'
import { WebCryptoBackupCipher } from './crypto/webCryptoBackupCipher'
import { WebCryptoPinHasher } from './crypto/webCryptoPinHasher'
import { createDatabase, type LibreDatabase } from './db/database'
import { DexieDebtRepository, DexieTransactionRunner } from './db/dexieRepositories'
import { sampleCmfReport } from './import/cmfReportFixture'

/** Iteraciones bajas solo para que las pruebas sean rápidas. */
const FAST = 1_000

describe('encoding', () => {
  it('ida y vuelta base64', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255])
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
    expect(() => base64ToBytes('no*válido')).toThrow()
  })

  it('compara en tiempo constante', () => {
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true)
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false)
    expect(constantTimeEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false)
  })
})

describe('WebCryptoBackupCipher', () => {
  const cipher = new WebCryptoBackupCipher(FAST)

  it('cifra y descifra con la contraseña correcta', async () => {
    const secret = '{"deuda":"Tarjeta ñandú","saldo":123456}'
    const payload = await cipher.encrypt(secret, 'contraseña-larga')
    expect(payload).not.toContain('Tarjeta')
    expect(await cipher.decrypt(payload, 'contraseña-larga')).toBe(secret)
  })

  it('cada cifrado usa sal e IV distintos', async () => {
    const a = JSON.parse(await cipher.encrypt('x', 'contraseña-larga')) as { kdf: { salt: string }; cipher: { iv: string } }
    const b = JSON.parse(await cipher.encrypt('x', 'contraseña-larga')) as { kdf: { salt: string }; cipher: { iv: string } }
    expect(a.kdf.salt).not.toBe(b.kdf.salt)
    expect(a.cipher.iv).not.toBe(b.cipher.iv)
  })

  it('rechaza contraseña incorrecta, archivos alterados y basura', async () => {
    const payload = await cipher.encrypt('dato', 'contraseña-larga')
    await expect(cipher.decrypt(payload, 'otra-contraseña')).rejects.toBeInstanceOf(BackupError)

    const envelope = JSON.parse(payload) as { data: string }
    const tampered = base64ToBytes(envelope.data)
    tampered[0] = (tampered[0] ?? 0) ^ 1
    await expect(
      cipher.decrypt(JSON.stringify({ ...envelope, data: bytesToBase64(tampered) }), 'contraseña-larga'),
    ).rejects.toBeInstanceOf(BackupError)

    await expect(cipher.decrypt('{}', 'x')).rejects.toBeInstanceOf(BackupError)
    await expect(cipher.decrypt('no json', 'x')).rejects.toBeInstanceOf(BackupError)
    const huge = { ...(JSON.parse(payload) as Record<string, unknown>), kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1e9, salt: 'AAAA' } }
    await expect(cipher.decrypt(JSON.stringify(huge), 'x')).rejects.toBeInstanceOf(BackupError)
  })
})

describe('WebCryptoPinHasher', () => {
  it('verifica el PIN correcto y rechaza los demás', async () => {
    const hasher = new WebCryptoPinHasher(FAST)
    const stored = await hasher.hash('2580')
    expect(stored.hash).not.toContain('2580')
    expect(await hasher.verify('2580', stored)).toBe(true)
    expect(await hasher.verify('2581', stored)).toBe(false)
    expect(await hasher.verify('2580', { ...stored, salt: '%%%' })).toBe(false)
    expect(await hasher.verify('2580', { ...stored, iterations: 1e9 })).toBe(false)
  })
})

describe('IcsCalendarSerializer', () => {
  it('genera eventos de día completo con avisos', () => {
    const ics = new IcsCalendarSerializer().serialize(
      [{ uid: 'abc-2027-01@libre-de-deudas', date: { year: 2027, month: 1, day: 31 }, title: 'Vence: Tarjeta, CMR', description: 'Cuota: $45.000' }],
      new Date('2026-12-04T15:00:00.123Z'),
    )
    expect(ics).toContain('BEGIN:VCALENDAR\r\n')
    expect(ics).toContain('DTSTART;VALUE=DATE:20270131\r\n')
    expect(ics).toContain('DTEND;VALUE=DATE:20270201\r\n')
    expect(ics).toContain('DTSTAMP:20261204T150000Z\r\n')
    expect(ics).toContain('SUMMARY:Vence: Tarjeta\\, CMR\r\n')
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('escapa caracteres especiales y elimina saltos de línea (evita inyectar propiedades)', () => {
    expect(escapeText('a;b,c\\d')).toBe('a\\;b\\,c\\\\d')
    expect(escapeText('x\r\nATTACH:http://malo')).toBe('x ATTACH:http://malo')
  })

  it('corta líneas largas sin partir caracteres multibyte', () => {
    const folded = foldLine(`SUMMARY:${'ñ'.repeat(80)}`)
    const encoder = new TextEncoder()
    for (const part of folded.split('\r\n')) expect(encoder.encode(part).length).toBeLessThanOrEqual(75)
    expect(folded.replace(/\r\n /g, '')).toBe(`SUMMARY:${'ñ'.repeat(80)}`)
  })
})

describe('Integración con IndexedDB (Dexie)', () => {
  let db: LibreDatabase | undefined

  afterEach(async () => {
    if (db) {
      db.close()
      await db.delete()
    }
  })

  function container() {
    db = createDatabase(`test-${crypto.randomUUID()}`)
    return createContainer({
      db,
      clock: new FixedClock('2026-12-04T15:00:00.000Z'),
      ids: new SequentialIds(),
      cryptoIterations: FAST,
    })
  }

  const input = {
    name: 'Crédito consumo',
    kind: 'consumo' as const,
    balance: 2_000_000,
    monthlyRate: 0.018,
    minimumPayment: 120_000,
    dueDay: 10,
    remainingInstallments: 20,
  }

  it('guarda deudas, pagos y presupuesto de forma persistente', async () => {
    const app = container()
    const debt = await app.debts.create(input)
    await app.payments.register({ debtId: debt.id, amount: 120_000, date: '2026-12-04', note: 'Cuota 1' })
    await app.budget.create({ type: 'ingreso', name: 'Sueldo', amount: 1_400_000 })
    await app.plan.savePreferences({ strategy: 'snowball', extraMonthly: 30_000 })

    const data = await app.store.readAll()
    expect(data.debts[0]?.balance).toBe(1_880_000)
    expect(data.payments).toHaveLength(1)
    expect(data.budgetItems).toHaveLength(1)
    expect(data.settings).toMatchObject({ strategy: 'snowball', extraMonthly: 30_000 })
  })

  it('la transacción se deshace completa si algo falla', async () => {
    const app = container()
    const debt = await app.debts.create(input)
    await expect(
      app.payments.register({ debtId: debt.id, amount: 5_000_000, date: '2026-12-04', note: '' }),
    ).rejects.toThrow()
    const data = await app.store.readAll()
    expect(data.debts[0]?.balance).toBe(2_000_000)
    expect(data.payments).toHaveLength(0)
  })

  it('DexieTransactionRunner revierte lo escrito si el trabajo falla a mitad de camino', async () => {
    const app = container()
    if (!db) throw new Error('sin base de datos')
    const runner = new DexieTransactionRunner(db)
    const repository = new DexieDebtRepository(db)
    const debt = await app.debts.create(input)
    await expect(
      runner.run(async () => {
        await repository.save({ ...debt, balance: 1 })
        throw new Error('falla simulada')
      }),
    ).rejects.toThrow('falla simulada')
    expect((await repository.findById(debt.id))?.balance).toBe(2_000_000)
  })

  it('eliminar una deuda borra sus pagos', async () => {
    const app = container()
    const debt = await app.debts.create(input)
    await app.payments.register({ debtId: debt.id, amount: 10_000, date: '2026-12-04', note: '' })
    await app.debts.remove(debt.id)
    const data = await app.store.readAll()
    expect(data.debts).toHaveLength(0)
    expect(data.payments).toHaveLength(0)
  })

  it('respaldo cifrado real: exporta, borra e importa', async () => {
    const app = container()
    const debt = await app.debts.create(input)
    await app.payments.register({ debtId: debt.id, amount: 10_000, date: '2026-12-04', note: '' })
    await app.security.enablePin('2580')
    const file = await app.backup.exportBackup('mi-clave-larga')
    expect(file.content).not.toContain('Crédito')

    const other = container()
    await other.security.enablePin('9999')
    await expect(other.backup.importBackup(file.content, 'equivocada')).rejects.toBeInstanceOf(BackupError)
    const summary = await other.backup.importBackup(file.content, 'mi-clave-larga')
    expect(summary).toEqual({ debts: 1, payments: 1, budgetItems: 0 })
    const data = await other.store.readAll()
    expect(data.debts[0]?.name).toBe('Crédito consumo')
    // El PIN del teléfono de destino se conserva.
    expect(await other.security.verifyPin('9999')).toBe(true)
  })

  it('genera el archivo de vencimientos', async () => {
    const app = container()
    await app.debts.create(input)
    const file = app.reminders.exportCalendar((await app.store.readAll()).debts)
    expect(file.filename).toBe('vencimientos-2026-12-04.ics')
    expect(file.mimeType).toBe('text/calendar')
    expect(file.content.match(/BEGIN:VEVENT/g)).toHaveLength(12)
  })
})

describe('Compatibilidad hacia atrás', () => {
  const legacyDebt = {
    id: 'legacy-1',
    name: 'Tarjeta antigua',
    kind: 'tarjeta',
    balance: 500_000,
    originalBalance: 600_000,
    monthlyRate: 0.025,
    minimumPayment: 40_000,
    dueDay: 5,
    remainingInstallments: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  }

  it('migra la base de datos de la versión 1 sin perder datos', async () => {
    const name = `legacy-${crypto.randomUUID()}`
    const v1 = new Dexie(name)
    v1.version(1).stores({ debts: 'id', payments: 'id, debtId', budgetItems: 'id', settings: 'key' })
    await v1.table('debts').put(legacyDebt)
    v1.close()

    const db = createDatabase(name)
    const migrated = await new DexieDebtRepository(db).findById('legacy-1')
    expect(migrated).toEqual({ ...legacyDebt, sourceRefs: [] })
    db.close()
    await db.delete()
  })

  it('restaura respaldos creados con la versión 1', async () => {
    const db = createDatabase(`test-${crypto.randomUUID()}`)
    const app = createContainer({ db, clock: new FixedClock('2026-12-04T15:00:00.000Z'), ids: new SequentialIds(), cryptoIterations: FAST })
    const v1Document = {
      app: 'libre-de-deudas',
      schemaVersion: 1,
      exportedAt: '2026-12-02T10:00:00.000Z',
      data: { debts: [legacyDebt], payments: [], budgetItems: [], plan: { strategy: 'avalanche', extraMonthly: 0 } },
    }
    const file = await new WebCryptoBackupCipher(FAST).encrypt(JSON.stringify(v1Document), 'clave-antigua')
    await app.backup.importBackup(file, 'clave-antigua')
    const data = await app.store.readAll()
    expect(data.debts[0]).toEqual({ ...legacyDebt, sourceRefs: [] })
    db.close()
    await db.delete()
  })
})

describe('Importación del informe CMF (integración)', () => {
  it('lee el CSV, propone deudas y las guarda con sus códigos', async () => {
    const db = createDatabase(`test-${crypto.randomUUID()}`)
    const app = createContainer({ db, clock: new FixedClock('2026-12-04T15:00:00.000Z'), ids: new SequentialIds(), cryptoIterations: FAST })
    const preview = await app.debtImport.preview(sampleCmfReport())
    expect(preview.proposals).toHaveLength(5)
    const card = preview.proposals.find((proposal) => proposal.parts === 3)
    if (!card) throw new Error('sin tarjeta agrupada')
    await app.debtImport.apply([
      {
        action: 'create',
        key: card.key,
        refs: card.refs,
        input: { name: card.suggestedName, kind: card.kind, balance: card.balance, monthlyRate: 0.029, minimumPayment: 60_000, dueDay: 5, remainingInstallments: null },
      },
    ])
    const again = await app.debtImport.preview(sampleCmfReport())
    expect(again.proposals.find((proposal) => proposal.key === card.key)?.existingDebt?.balance).toBe(1_020_000)

    // El respaldo conserva los códigos de operación.
    const backup = await app.backup.exportBackup('clave-larga-1')
    const other = createContainer({ db: createDatabase(`test-${crypto.randomUUID()}`), clock: new FixedClock('2026-12-04T15:00:00.000Z'), cryptoIterations: FAST })
    await other.backup.importBackup(backup.content, 'clave-larga-1')
    expect((await other.store.readAll()).debts[0]?.sourceRefs).toEqual(card.refs)
    db.close()
    await db.delete()
  })
})
