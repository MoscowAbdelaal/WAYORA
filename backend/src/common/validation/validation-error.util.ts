import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

export interface FieldValidationError {
  field: string;
  messages: string[];
}

/** Converts class-validator output into the shared field-error API contract. */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  const fieldErrors = flattenValidationErrors(errors);
  return new BadRequestException({
    message: fieldErrors.flatMap((error) => error.messages),
    errors: fieldErrors,
  });
}

function flattenValidationErrors(errors: ValidationError[], parentPath = ''): FieldValidationError[] {
  return errors.flatMap((error) => {
    const field = parentPath ? `${parentPath}.${error.property}` : error.property;
    const own = error.constraints
      ? [{ field, messages: Object.values(error.constraints) }]
      : [];
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}
