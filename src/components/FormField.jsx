import { useId } from 'react';

/**
 * @typedef {Object} FormFieldProps
 * @property {string} label Visible label text.
 * @property {string} [id] Input id; generated when omitted.
 * @property {string} [hint] Helper text under the field.
 * @property {string} [error] Validation message; marks the field invalid.
 * @property {(fieldId: string, describedBy: string | undefined) => import('react').ReactNode} [children]
 *   Render prop for a custom control (e.g. a select). Receives the id and aria-describedby value.
 */

/**
 * Label + input pair with accessible hint and error text.
 * Any other props (type, value, onChange…) are passed to the <input>.
 * @param {FormFieldProps & Omit<import('react').InputHTMLAttributes<HTMLInputElement>, 'children'>} props
 */
function FormField({ label, id, children, hint, error, ...inputProps }) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field ${error ? 'field--invalid' : ''}`}>
      <label htmlFor={fieldId} className="field__label">
        {label}
      </label>
      {children ? (
        children(fieldId, describedBy)
      ) : (
        <input
          id={fieldId}
          className="field__input"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...inputProps}
        />
      )}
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
  );
}

export default FormField;
