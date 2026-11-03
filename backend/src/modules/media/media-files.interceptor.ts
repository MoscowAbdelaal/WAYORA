import { BadRequestException, CallHandler, ExecutionContext, NestInterceptor, PayloadTooLargeException } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { catchError, from, mergeAll, Observable, throwError } from 'rxjs';
import { MAX_IMAGE_SIZE_BYTES, MAX_REQUEST_FILES } from './media.constants';

const multerFilesInterceptor = new (FilesInterceptor('files', MAX_REQUEST_FILES, {
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: MAX_REQUEST_FILES },
}))();

export class MediaFilesInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const result = multerFilesInterceptor.intercept(context, next);
    const stream = result instanceof Promise ? from(result).pipe(mergeAll()) : result;
    return stream.pipe(
      catchError((error: unknown) => {
        if (error instanceof PayloadTooLargeException) {
          return throwError(() => new PayloadTooLargeException({
            message: ['Each image must be 5 MB or smaller'],
            errors: [{ field: 'files', messages: ['Each image must be 5 MB or smaller'] }],
          }));
        }
        if (error instanceof BadRequestException && ['Unexpected field', 'Too many files'].includes(error.message)) {
          return throwError(() => new BadRequestException({
            message: ['Upload no more than five image files at a time using the files field'],
            errors: [{ field: 'files', messages: ['Upload no more than five image files at a time using the files field'] }],
          }));
        }
        if (isMulterError(error) && error.code === 'LIMIT_FILE_SIZE') {
          return throwError(() => new PayloadTooLargeException({
            message: ['Each image must be 5 MB or smaller'],
            errors: [{ field: 'files', messages: ['Each image must be 5 MB or smaller'] }],
          }));
        }
        if (isMulterError(error)) {
          return throwError(() => new BadRequestException({
            message: ['Upload no more than five image files at a time using the files field'],
            errors: [{ field: 'files', messages: ['Upload no more than five image files at a time using the files field'] }],
          }));
        }
        return throwError(() => error);
      }),
    );
  }
}

function isMulterError(error: unknown): error is { name: string; code: string } {
  return typeof error === 'object' && error !== null &&
    'name' in error && error.name === 'MulterError' &&
    'code' in error && typeof error.code === 'string';
}
