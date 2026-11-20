import React from 'react';
import { describedBy, fieldClasses, FormField, type FieldMessages } from './form-field';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement>, FieldMessages {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, id, className, required, children, ...props },
  ref,
) {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={required}>
      <select
        {...props}
        ref={ref}
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={fieldClasses(Boolean(error), `h-10 ${className ?? ''}`)}
      >
        {children}
      </select>
    </FormField>
  );
});
