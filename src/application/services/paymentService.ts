import { applyPayment, assertValidDebt, revertPayment } from '../../domain/debt'
import { assertValidPayment, type Payment } from '../../domain/payment'
import { ValidationError, NotFoundError } from '../errors'
import type { Clock, DebtRepository, IdGenerator, PaymentRepository, TransactionRunner } from '../ports'
import { parseInput, paymentInputSchema, type PaymentInput } from '../schemas'

export interface PaymentServiceDeps {
  readonly debts: DebtRepository
  readonly payments: PaymentRepository
  readonly transactions: TransactionRunner
  readonly clock: Clock
  readonly ids: IdGenerator
}

/** Casos de uso de pagos. Cada pago descuenta el saldo de su deuda de forma atómica. */
export class PaymentService {
  private readonly deps: PaymentServiceDeps

  constructor(deps: PaymentServiceDeps) {
    this.deps = deps
  }

  async register(input: PaymentInput): Promise<Payment> {
    const data = parseInput(paymentInputSchema, input)
    return this.deps.transactions.run(async () => {
      const debt = await this.deps.debts.findById(data.debtId)
      if (!debt) throw new NotFoundError('La deuda ya no existe.')
      if (data.amount > debt.balance) {
        throw new ValidationError({ amount: 'El pago no puede ser mayor que el saldo de la deuda.' })
      }
      const now = this.deps.clock.now().toISOString()
      const payment: Payment = { id: this.deps.ids.newId(), ...data, createdAt: now }
      assertValidPayment(payment)
      const updatedDebt = applyPayment(debt, data.amount, now)
      assertValidDebt(updatedDebt)
      await this.deps.debts.save(updatedDebt)
      await this.deps.payments.save(payment)
      return payment
    })
  }

  /** Borra un pago registrado por error y devuelve su monto al saldo de la deuda. */
  async remove(paymentId: string): Promise<void> {
    await this.deps.transactions.run(async () => {
      const payment = await this.deps.payments.findById(paymentId)
      if (!payment) throw new NotFoundError('El pago ya no existe.')
      const debt = await this.deps.debts.findById(payment.debtId)
      if (debt) {
        await this.deps.debts.save(revertPayment(debt, payment.amount, this.deps.clock.now().toISOString()))
      }
      await this.deps.payments.remove(paymentId)
    })
  }
}
