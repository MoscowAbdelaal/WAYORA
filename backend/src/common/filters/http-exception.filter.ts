import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // A browser closing a request while its body is being read is a normal
    // disconnect. There is no client left to receive an error response.
    if (request.aborted || response.destroyed || isRequestAborted(exception))
      return;

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] = 'Internal server error';
    let errors: unknown = null;
    let field: string | undefined;

    if (isMulterError(exception)) {
      if (exception.code === 'LIMIT_FILE_SIZE') {
        response.status(HttpStatus.PAYLOAD_TOO_LARGE);
        message = ['Each image must be 5 MB or smaller'];
        errors = [
          { field: 'files', messages: ['Each image must be 5 MB or smaller'] },
        ];
      } else {
        response.status(HttpStatus.BAD_REQUEST);
        message = [
          'Upload no more than five image files at a time using the files field',
        ];
        errors = [
          {
            field: 'files',
            messages: [
              'Upload no more than five image files at a time using the files field',
            ],
          },
        ];
      }
    } else if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resObj = exceptionResponse as Record<string, unknown>;
        message = (resObj.message as string | string[]) || exception.message;
        errors = resObj.errors || resObj.error || null;
        field = typeof resObj.field === 'string' ? resObj.field : undefined;
      } else {
        message = exceptionResponse as string;
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled Exception: ${exception.message}`,
        exception.stack,
      );
      message = 'An unexpected server error occurred';
    }

    const responseStatus = isMulterError(exception)
      ? exception.code === 'LIMIT_FILE_SIZE'
        ? HttpStatus.PAYLOAD_TOO_LARGE
        : HttpStatus.BAD_REQUEST
      : status;
    response.status(responseStatus).json({
      statusCode: responseStatus,
      timestamp: new Date().toISOString(),
      path: sanitizedRequestPath(request.url),
      message,
      ...(errors ? { error: errors } : {}),
      ...(field ? { field } : {}),
    });
  }
}

function sanitizedRequestPath(requestUrl: string): string {
  const parsed = new URL(requestUrl, 'http://wayora.invalid');
  for (const key of parsed.searchParams.keys()) {
    if (/(?:token|secret|password|credential|authorization|api[_-]?key|signature)/i.test(key)) {
      parsed.searchParams.set(key, '[REDACTED]');
    }
  }
  return `${parsed.pathname}${parsed.search}`;
}

function isMulterError(
  exception: unknown,
): exception is { name: string; code: string } {
  return (
    typeof exception === 'object' &&
    exception !== null &&
    'name' in exception &&
    exception.name === 'MulterError' &&
    'code' in exception &&
    typeof exception.code === 'string'
  );
}

function isRequestAborted(exception: unknown): boolean {
  if (typeof exception !== 'object' || exception === null) return false;
  const error = exception as {
    type?: unknown;
    code?: unknown;
    message?: unknown;
  };
  return (
    error.type === 'request.aborted' ||
    (error.code === 'ECONNABORTED' && error.message === 'request aborted')
  );
}
