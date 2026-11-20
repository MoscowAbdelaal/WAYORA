import React from 'react';
import { describedBy, fieldClasses, FormField, type FieldMessages } from './form-field';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>, FieldMessages {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, id, className, required, ...props },
  ref,
) {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={required}>
      <input
        {...props}
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={fieldClasses(Boolean(error), `h-10 ${className ?? ''}`)}
      />
    </FormField>
  );
});
