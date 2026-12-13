import {
  BadRequestException,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  it('preserves an actionable field path from a business validation error', () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = { url: '/api/flight-bookings/summary' };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    new HttpExceptionFilter().catch(
      new BadRequestException({
        message: 'Must be between 0 and 2',
        field: 'passengers.0.extraBags',
      }),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: 'Must be between 0 and 2',
        field: 'passengers.0.extraBags',
      }),
    );
  });

  it('redacts credential-like query parameters from error paths', () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const request = { url: '/api/auth/verify-email?token=single-use-secret&source=email' };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    new HttpExceptionFilter().catch(new BadRequestException('Invalid or expired verification link'), host);

    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({
      path: '/api/auth/verify-email?token=%5BREDACTED%5D&source=email',
    }));
    expect(JSON.stringify(response.json.mock.calls[0][0])).not.toContain('single-use-secret');
  });

  it('silently ignores a request-body abort after the client disconnects', () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      destroyed: false,
    };
    const request = { url: '/api/flight-bookings/summary', aborted: false };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;
    const logError = jest.spyOn(Logger.prototype, 'error');
    const aborted = Object.assign(new Error('request aborted'), {
      type: 'request.aborted',
      code: 'ECONNABORTED',
      status: 400,
    });

    new HttpExceptionFilter().catch(aborted, host);

    expect(logError).not.toHaveBeenCalled();
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    logError.mockRestore();
  });
});
