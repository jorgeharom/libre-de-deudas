import { useId, type ReactNode } from 'react'
import { formatMoneyInput } from '../input'

interface FieldShellProps {
  readonly label: string
  readonly hint?: string | undefined
  readonly error?: string | undefined
  readonly children: (ids: { inputId: string; describedBy: string | undefined }) => ReactNode
}

/** Etiqueta, ayuda y error accesibles para cualquier campo. */
function FieldShell({ label, hint, error, children }: FieldShellProps) {
  const inputId = useId()
  const hintId = useId()
  const errorId = useId()
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className={error ? 'field field--invalid' : 'field'}>
      <label htmlFor={inputId}>{label}</label>
      {children({ inputId, describedBy })}
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  )
}

interface TextFieldProps {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly hint?: string | undefined
  readonly error?: string | undefined
  readonly placeholder?: string
  readonly maxLength?: number
  readonly inputMode?: 'text' | 'numeric' | 'decimal'
  readonly type?: 'text' | 'date' | 'password'
  readonly autoComplete?: string
  readonly suffix?: string
}

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  placeholder,
  maxLength,
  inputMode = 'text',
  type = 'text',
  autoComplete = 'off',
  suffix,
}: TextFieldProps) {
  return (
    <FieldShell label={label} hint={hint} error={error}>
      {({ inputId, describedBy }) => (
        <div className="input-wrap">
          <input
            id={inputId}
            type={type}
            value={value}
            inputMode={inputMode}
            placeholder={placeholder}
            maxLength={maxLength}
            autoComplete={autoComplete}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              onChange(event.target.value)
            }}
          />
          {suffix && <span className="input-suffix">{suffix}</span>}
        </div>
      )}
    </FieldShell>
  )
}

/** Campo de pesos: muestra separador de miles mientras se escribe. */
export function MoneyField(props: Omit<TextFieldProps, 'inputMode' | 'type' | 'suffix'>) {
  return (
    <TextField
      {...props}
      inputMode="numeric"
      placeholder={props.placeholder ?? '0'}
      onChange={(value) => {
        props.onChange(formatMoneyInput(value))
      }}
      suffix="CLP"
    />
  )
}

interface SelectFieldProps<T extends string> {
  readonly label: string
  readonly value: T
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly onChange: (value: T) => void
  readonly error?: string | undefined
}

export function SelectField<T extends string>({ label, value, options, onChange, error }: SelectFieldProps<T>) {
  return (
    <FieldShell label={label} error={error}>
      {({ inputId, describedBy }) => (
        <select
          id={inputId}
          value={value}
          aria-describedby={describedBy}
          onChange={(event) => {
            const selected = options.find((option) => option.value === event.target.value)
            if (selected) onChange(selected.value)
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  )
}

interface SegmentedProps<T extends string> {
  readonly label: string
  readonly value: T
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly onChange: (value: T) => void
}

/** Selector de opciones lado a lado (estilo iOS). */
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={option.value === value ? 'segmented__option segmented__option--active' : 'segmented__option'}
          onClick={() => {
            onChange(option.value)
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
