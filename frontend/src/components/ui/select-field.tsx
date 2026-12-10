import { useState } from 'react';
import type { ChoiceOption } from './combobox';
import { Combobox } from './combobox';

export function SelectField({ id, label, error, hint, className = '', options, value, defaultValue = '', onChange, ...props }: {
  id: string;
  label: string;
  options: ChoiceOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  error?: string;
  hint?: string;
  className?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  return <Combobox id={id} label={label} hint={hint} error={error} className={className} options={options} value={value ?? internalValue} onChange={(nextValue) => { if (value === undefined) setInternalValue(nextValue); onChange?.(nextValue); }} {...props} />;
}
