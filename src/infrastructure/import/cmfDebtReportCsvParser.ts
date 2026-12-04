/**
 * Lector del informe de deudas que descarga la CMF en formato CSV
 * (portal "Conoce tu deuda"). El archivo se trata como dato no confiable:
 * se valida cada columna y cada valor antes de usarlo.
 */
import { ImportFileError } from '../../application/errors'
import type { DebtReport, DebtReportParser, ReportedOperation } from '../../application/ports'
import { MAX_IMPORT_FILE_CHARS } from '../../application/services/debtImportService'
import { isValidCalendarDate, type CalendarDate } from '../../domain/dates'
import { MAX_SOURCE_REF_LENGTH, SOURCE_REF_PATTERN, type DebtKind } from '../../domain/debt'
import { MAX_PESOS } from '../../domain/money'

const MAX_ROWS = 500
const MAX_TEXT_LENGTH = 100

/** Columnas que se necesitan (nombres normalizados: mayúsculas y sin tildes). */
const COLUMNS = {
  reportDate: 'FECHA',
  institution: 'INSTITUCION FINANCIERA',
  reference: 'CODIGO DE LA OPERACION',
  creditType: 'TIPO DE CREDITO',
  monthlyCharge: 'CARGA FINANCIERA',
  finalDueDate: 'FECHA VENCIMIENTO FINAL PACTADA EN LA OPERACION',
  currentAmount: 'MONTO ACTUAL DE LA OPERACION',
} as const

const OVERDUE_COLUMN_PREFIX = 'MONTO MORA'

const FORMAT_ERROR = 'El archivo no tiene el formato del informe de deudas de la CMF (CSV de "Conoce tu deuda").'

export class CmfDebtReportCsvParser implements DebtReportParser {
  parse(content: string): DebtReport {
    if (content.length > MAX_IMPORT_FILE_CHARS) throw new ImportFileError('El archivo es demasiado grande para ser un informe de deudas.')
    const rows = parseCsv(content.replace(/^\uFEFF/, '')).filter((row) => row.some((cell) => cell.trim() !== ''))
    const header = rows[0]
    if (!header) throw new ImportFileError(FORMAT_ERROR)
    if (rows.length - 1 > MAX_ROWS) throw new ImportFileError('El informe tiene demasiadas filas.')

    const normalized = header.map(normalizeHeader)
    const index = (name: string): number => {
      const position = normalized.indexOf(name)
      if (position === -1) throw new ImportFileError(FORMAT_ERROR)
      return position
    }
    const columns = {
      reportDate: index(COLUMNS.reportDate),
      institution: index(COLUMNS.institution),
      reference: index(COLUMNS.reference),
      creditType: index(COLUMNS.creditType),
      monthlyCharge: index(COLUMNS.monthlyCharge),
      finalDueDate: index(COLUMNS.finalDueDate),
      currentAmount: index(COLUMNS.currentAmount),
    }
    const overdueColumns = normalized.flatMap((name, position) => (name.startsWith(OVERDUE_COLUMN_PREFIX) ? [position] : []))

    let reportDate: CalendarDate | null = null
    const operations: ReportedOperation[] = []
    const seenReferences = new Set<string>()

    for (const [rowIndex, row] of rows.slice(1).entries()) {
      const line = rowIndex + 2
      if (row.length !== header.length) throw new ImportFileError(`La fila ${String(line)} no tiene el formato esperado.`)
      const cell = (position: number): string => row[position]?.trim() ?? ''

      const date = parseDate(cell(columns.reportDate))
      if (!date) throw new ImportFileError(`La fila ${String(line)} no tiene una fecha válida.`)
      reportDate ??= date

      const reference = cell(columns.reference).replace(/\s+/g, ' ')
      if (reference === '' || reference.length > MAX_SOURCE_REF_LENGTH || !SOURCE_REF_PATTERN.test(reference)) {
        throw new ImportFileError(`La fila ${String(line)} tiene un código de operación inválido.`)
      }
      if (seenReferences.has(reference)) throw new ImportFileError(`La operación de la fila ${String(line)} está repetida.`)
      seenReferences.add(reference)

      const creditType = cleanText(cell(columns.creditType), line)
      operations.push({
        reference,
        institution: cleanText(cell(columns.institution), line),
        creditType,
        kind: kindFromCreditType(creditType),
        currentAmount: parseAmount(cell(columns.currentAmount), line),
        monthlyCharge: parseAmount(cell(columns.monthlyCharge), line),
        finalDueDate: parseDate(cell(columns.finalDueDate)),
        overdueAmount: overdueColumns.reduce((total, position) => total + parseAmount(cell(position), line), 0),
      })
    }

    if (!reportDate || operations.length === 0) throw new ImportFileError('El informe no trae deudas.')
    return { reportDate, operations }
  }
}

/** Tipo de crédito del informe → tipo de deuda de la app. */
export function kindFromCreditType(creditType: string): DebtKind {
  const text = normalizeHeader(creditType)
  if (text.includes('TARJETA')) return 'tarjeta'
  if (text.includes('LINEA')) return 'linea'
  if (text.includes('AVANCE')) return 'avance'
  if (text.includes('AUTOMOTRIZ')) return 'automotriz'
  if (text.includes('HIPOTECA') || text.includes('VIVIENDA')) return 'hipotecario'
  if (text.includes('CONSUMO')) return 'consumo'
  return 'otro'
}

/** Mayúsculas, sin tildes y con espacios simples, para comparar encabezados y textos. */
export function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanText(value: string, line: number): string {
  if (value === '' || value.length > MAX_TEXT_LENGTH || /\p{Cc}/u.test(value)) {
    throw new ImportFileError(`La fila ${String(line)} tiene un texto inválido.`)
  }
  return value
}

function parseAmount(value: string, line: number): number {
  if (!/^\d{1,13}$/.test(value)) throw new ImportFileError(`La fila ${String(line)} tiene un monto inválido.`)
  const amount = Number(value)
  if (amount > MAX_PESOS) throw new ImportFileError(`La fila ${String(line)} tiene un monto fuera de rango.`)
  return amount
}

/** Acepta "20-11-2026" y "17/03/2026". El 01/01/1900 del informe significa "sin fecha". */
function parseDate(value: string): CalendarDate | null {
  const match = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(value)
  if (!match) return null
  const date = { year: Number(match[3]), month: Number(match[2]), day: Number(match[1]) }
  if (date.year <= 1900 || !isValidCalendarDate(date)) return null
  return date
}

/**
 * Lector CSV mínimo según RFC 4180: separador coma, comillas dobles para
 * campos con comas o saltos de línea, y "" para una comilla literal.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i)
    if (inQuotes) {
      if (char === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') inQuotes = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text.charAt(i + 1) === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }
  if (inQuotes) throw new ImportFileError('El archivo tiene comillas sin cerrar.')
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}
