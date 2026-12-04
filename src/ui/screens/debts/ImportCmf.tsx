import { useId, useState, type SubmitEvent } from 'react'
import { ImportValidationError } from '../../../application/errors'
import {
  MAX_IMPORT_FILE_CHARS,
  type ImportDecision,
  type ImportPreview,
  type ImportProposal,
} from '../../../application/services/debtImportService'
import { formatInteger, formatPesos, formatShortDate } from '../../../shared/format'
import { useApp } from '../../AppContext'
import { MoneyField, TextField } from '../../components/fields'
import { Icon } from '../../components/icons'
import { useToast } from '../../components/Toast'
import { describeError } from '../../errors'
import { parseInteger, parseMoneyInput, parsePercentInput } from '../../input'
import { DEBT_KIND_LABELS } from '../../labels'
import { readTextFileAnyEncoding } from '../../platform'

/** Lo que la persona completa o ajusta para cada deuda propuesta. */
interface Draft {
  readonly selected: boolean
  readonly name: string
  readonly rate: string
  readonly payment: string
  readonly dueDay: string
}

type Drafts = Readonly<Record<string, Draft>>
type ErrorsByKey = Readonly<Record<string, Readonly<Record<string, string>>>>

function initialDrafts(preview: ImportPreview): Drafts {
  return Object.fromEntries(
    preview.proposals.map((proposal) => [
      proposal.key,
      {
        selected: proposal.selectedByDefault,
        name: proposal.suggestedName,
        rate: '',
        payment: proposal.suggestedMinimumPayment === null ? '' : formatInteger(proposal.suggestedMinimumPayment),
        dueDay: proposal.suggestedDueDay === null ? '' : String(proposal.suggestedDueDay),
      },
    ]),
  )
}

function toDecision(proposal: ImportProposal, draft: Draft): ImportDecision {
  if (proposal.existingDebt) {
    return {
      action: 'update',
      key: proposal.key,
      debtId: proposal.existingDebt.id,
      balance: proposal.balance,
      refs: proposal.refs,
    }
  }
  return {
    action: 'create',
    key: proposal.key,
    refs: proposal.refs,
    input: {
      name: draft.name,
      kind: proposal.kind,
      balance: proposal.balance,
      monthlyRate: parsePercentInput(draft.rate),
      minimumPayment: parseMoneyInput(draft.payment),
      dueDay: parseInteger(draft.dueDay),
      remainingInstallments: null,
    },
  }
}

/**
 * Importación del informe de deudas de la CMF en dos pasos: elegir el
 * archivo (se lee en el teléfono) y revisar cada deuda antes de guardar.
 */
export function ImportCmf({ onDone }: { readonly onDone: () => void }) {
  const { container, refresh } = useApp()
  const { show } = useToast()
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [drafts, setDrafts] = useState<Drafts>({})
  const [errors, setErrors] = useState<ErrorsByKey>({})
  const [busy, setBusy] = useState(false)

  const loadFile = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setBusy(true)
    try {
      const content = await readTextFileAnyEncoding(file, MAX_IMPORT_FILE_CHARS)
      const next = await container.debtImport.preview(content)
      setPreview(next)
      setDrafts(initialDrafts(next))
      setErrors({})
    } catch (error) {
      show(describeError(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const updateDraft = (key: string, change: Partial<Draft>): void => {
    setDrafts((current) => {
      const draft = current[key]
      return draft ? { ...current, [key]: { ...draft, ...change } } : current
    })
  }

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    if (!preview) return
    const decisions = preview.proposals.flatMap((proposal) => {
      const draft = drafts[proposal.key]
      return draft?.selected ? [toDecision(proposal, draft)] : []
    })
    setBusy(true)
    try {
      const result = await container.debtImport.apply(decisions)
      await refresh()
      const parts = [
        result.created > 0 ? `${String(result.created)} ${result.created === 1 ? 'deuda nueva' : 'deudas nuevas'}` : null,
        result.updated > 0 ? `${String(result.updated)} ${result.updated === 1 ? 'saldo actualizado' : 'saldos actualizados'}` : null,
      ].filter(Boolean)
      show(`Importación lista: ${parts.join(' y ')}.`)
      onDone()
    } catch (error) {
      if (error instanceof ImportValidationError) setErrors(error.errorsByKey)
      show(describeError(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!preview) {
    return (
      <div>
        <ol className="steps">
          <li>
            Entra a <strong>conocetudeuda.cmfchile.cl</strong> con tu ClaveÚnica.
          </li>
          <li>Descarga tu informe de deudas en formato CSV.</li>
          <li>Elige ese archivo aquí abajo.</li>
        </ol>
        <p className="notice">
          <Icon name="check" /> El archivo se lee dentro de tu teléfono. No se sube a ningún lado y no necesitas claves del
          banco.
        </p>
        <div className="field">
          <label htmlFor="cmf-file">Informe de deudas (CSV)</label>
          <input
            id="cmf-file"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => {
              void loadFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </div>
        {busy && <p className="muted">Leyendo el archivo…</p>}
      </div>
    )
  }

  const selectedCount = preview.proposals.filter((proposal) => drafts[proposal.key]?.selected).length

  return (
    <form onSubmit={submit} noValidate>
      <p className="muted">
        Informe al {formatShortDate(preview.reportDate)} · deuda total {formatPesos(preview.totalBalance)}. Los saldos
        llegan con unos días de desfase.
      </p>
      <p className="muted">
        El informe no trae la tasa ni el pago de las tarjetas: complétalos con tu estado de cuenta. Puedes cambiarlos
        después.
      </p>
      <ul className="list">
        {preview.proposals.map((proposal) => {
          const draft = drafts[proposal.key]
          if (!draft) return null
          return (
            <li key={proposal.key}>
              <ProposalCard
                proposal={proposal}
                draft={draft}
                errors={errors[proposal.key] ?? {}}
                onChange={(change) => {
                  updateDraft(proposal.key, change)
                }}
              />
            </li>
          )
        })}
      </ul>
      <div className="actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => {
            setPreview(null)
          }}
        >
          Otro archivo
        </button>
        <button type="submit" className="button" disabled={busy || selectedCount === 0}>
          {busy ? 'Guardando…' : `Importar ${String(selectedCount)}`}
        </button>
      </div>
    </form>
  )
}

interface ProposalCardProps {
  readonly proposal: ImportProposal
  readonly draft: Draft
  readonly errors: Readonly<Record<string, string>>
  readonly onChange: (change: Partial<Draft>) => void
}

function ProposalCard({ proposal, draft, errors, onChange }: ProposalCardProps) {
  const checkboxId = useId()
  const isCardOrLine = proposal.kind === 'tarjeta' || proposal.kind === 'linea'
  return (
    <div className={draft.selected ? 'card import-card' : 'card import-card import-card--off'}>
      <div className="import-card__top">
        <input
          id={checkboxId}
          type="checkbox"
          className="checkbox"
          checked={draft.selected}
          onChange={(event) => {
            onChange({ selected: event.target.checked })
          }}
        />
        <label htmlFor={checkboxId} className="import-card__title">
          <span>{proposal.existingDebt ? proposal.existingDebt.name : draft.name}</span>
          <strong>{formatPesos(proposal.balance)}</strong>
        </label>
      </div>
      <p className="debt-card__meta">
        {proposal.institution} · {DEBT_KIND_LABELS[proposal.kind]}
        {proposal.parts > 1 && ` · une ${String(proposal.parts)} líneas del informe`}
      </p>
      {proposal.overdueAmount > 0 && (
        <p className="badge badge--warning">
          <Icon name="alert" /> {formatPesos(proposal.overdueAmount)} en mora
        </p>
      )}
      {errors.form && <p className="field__error">{errors.form}</p>}

      {draft.selected && proposal.existingDebt && (
        <p className="notice notice--info">
          Ya la tienes registrada: su saldo pasará de {formatPesos(proposal.existingDebt.balance)} a{' '}
          {formatPesos(proposal.balance)}.
        </p>
      )}

      {draft.selected && !proposal.existingDebt && (
        <div className="import-card__fields">
          <TextField
            label="Nombre"
            value={draft.name}
            maxLength={60}
            onChange={(name) => {
              onChange({ name })
            }}
            error={errors.name}
          />
          <TextField
            label="Tasa de interés mensual"
            value={draft.rate}
            inputMode="decimal"
            placeholder="Ej.: 2,5"
            suffix="%"
            onChange={(rate) => {
              onChange({ rate })
            }}
            error={errors.monthlyRate}
          />
          <MoneyField
            label={isCardOrLine ? 'Lo que pagas al mes (mínimo o más)' : 'Cuota mensual'}
            value={draft.payment}
            hint={isCardOrLine ? 'El informe trae el total facturado, no tu pago mínimo.' : undefined}
            onChange={(payment) => {
              onChange({ payment })
            }}
            error={errors.minimumPayment}
          />
          <TextField
            label="Día de vencimiento"
            value={draft.dueDay}
            inputMode="numeric"
            maxLength={2}
            placeholder="Ej.: 5"
            onChange={(dueDay) => {
              onChange({ dueDay })
            }}
            error={errors.dueDay}
          />
        </div>
      )}
    </div>
  )
}
