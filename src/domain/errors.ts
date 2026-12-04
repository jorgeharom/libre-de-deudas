/**
 * Error de regla de negocio. Se lanza cuando una operación violaría una
 * invariante del dominio (por ejemplo, un saldo negativo).
 */
export class DomainError extends Error {
  override readonly name = 'DomainError'
}
