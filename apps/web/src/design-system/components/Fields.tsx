import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'

interface FieldProps {
  label: string
  hint?: string
  error?: string
}

function useField(id: string | undefined, hint: string | undefined, error: string | undefined, describedBy: string | undefined) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const hintId = hint ? fieldId + '-hint' : undefined
  const errorId = error ? fieldId + '-error' : undefined

  return {
    id: fieldId,
    hintId,
    errorId,
    describedBy: [describedBy, hintId, errorId].filter(Boolean).join(' ') || undefined,
  }
}

function FieldFrame({
  id, label, hint, hintId, error, errorId, children,
}: FieldProps & { id: string; hintId?: string; errorId?: string; children: ReactNode }) {
  return (
    <div className="fl-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="fl-field-hint" id={hintId}>{hint}</p>}
      {error && <p className="fl-field-error" id={errorId} role="alert">{error}</p>}
    </div>
  )
}

export function TextField({
  label, hint, error, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, className = '', ...props
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const field = useField(id, hint, error, describedBy)
  return (
    <FieldFrame {...field} label={label} hint={hint} error={error}>
      <input {...props} id={field.id} className={('fl-control ' + className).trim()}
        aria-describedby={field.describedBy} aria-invalid={error ? true : invalid} />
    </FieldFrame>
  )
}

export function TextArea({
  label, hint, error, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, className = '', ...props
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useField(id, hint, error, describedBy)
  return (
    <FieldFrame {...field} label={label} hint={hint} error={error}>
      <textarea {...props} id={field.id} className={('fl-control ' + className).trim()}
        aria-describedby={field.describedBy} aria-invalid={error ? true : invalid} />
    </FieldFrame>
  )
}
