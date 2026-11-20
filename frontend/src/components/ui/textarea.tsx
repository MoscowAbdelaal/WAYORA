import React from 'react';
import { describedBy, fieldClasses, FormField, type FieldMessages } from './form-field';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement>, FieldMessages {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, id, className, required, rows = 4, ...props },
  ref,
) {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        {...props}
        ref={ref}
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={fieldClasses(Boolean(error), `min-h-24 py-2 ${className ?? ''}`)}
      />
    </FormField>
  );
});
