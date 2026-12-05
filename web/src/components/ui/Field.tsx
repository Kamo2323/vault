import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'

type Common = {
  /** A visible label above the box. Without it, pass `aria-label`. */
  label?: ReactNode
  /** A quiet line under the box. */
  hint?: ReactNode
  /** Replaces the hint, in the danger colour, and marks the input invalid. */
  error?: ReactNode
  /** A 16px glyph at the start of the box. */
  icon?: ReactNode
  /** Sits at the end of the box: key hints (`<Kbd>`), a small button. */
  trailing?: ReactNode
  /** md is 36px. lg is 48px (the Home composer, the big search). */
  size?: 'md' | 'lg'
  /** Class for the outer wrapper. */
  className?: string
}

type AsInput = Common &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className'> & {
    multiline?: false
    ref?: Ref<HTMLInputElement>
  }
type AsTextarea = Common &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & {
    /** Render a textarea instead of an input. */
    multiline: true
    ref?: Ref<HTMLTextAreaElement>
  }

export type FieldProps = AsInput | AsTextarea

/**
 * A text input in a hairline box, with an optional leading glyph and trailing
 * key hint. Every other prop goes to the `<input>` (or `<textarea>`).
 *
 *   <Field icon={<Search />} placeholder="Search the vault" aria-label="Search the vault"
 *          trailing={<Keys keys={['Ctrl', 'K']} />} />
 *   <Field label="Name" hint="Shown on the Devices page." value={v} onChange={...} />
 */
export function Field(props: FieldProps) {
  const { label, hint, error, icon, trailing, size = 'md', className, multiline, ref, id, ...rest } = props
  const auto = useId()
  const inputId = id ?? auto
  const noteId = hint || error ? `${inputId}-note` : undefined
  const shared = {
    id: inputId,
    className: 'ui-field__input',
    'aria-invalid': error ? true : undefined,
    'aria-describedby': noteId,
    // The box is a label too (so a click anywhere in it focuses the input); name the input by the visible label alone
    'aria-labelledby': label ? `${inputId}-label` : undefined,
  }
  return (
    <div className={className ? `ui-field ${className}` : 'ui-field'} data-size={size}>
      {label && (
        <label className="ui-field__label" id={`${inputId}-label`} htmlFor={inputId}>
          {label}
        </label>
      )}
      <label className="ui-field__box" data-multiline={multiline || undefined} data-invalid={error ? '' : undefined} htmlFor={inputId}>
        {icon}
        {multiline ? (
          <textarea ref={ref as Ref<HTMLTextAreaElement>} {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...shared} />
        ) : (
          <input ref={ref as Ref<HTMLInputElement>} {...(rest as InputHTMLAttributes<HTMLInputElement>)} {...shared} />
        )}
        {trailing}
      </label>
      {(error || hint) && (
        <p className="ui-field__hint" id={noteId} data-error={error ? '' : undefined}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}
