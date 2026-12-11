import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type ApiError } from '@boleteria/shared';
import { type Response } from 'express';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { isExclusionViolation, isUniqueViolation } from '../prisma/errors';

const REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/** Turns any error into the standard body { statusCode, error, message, details? }. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const body = toApiError(exception);
    if (body.statusCode >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    }
    res.status(body.statusCode).json(body);
  }
}

export function toApiError(exception: unknown): ApiError {
  if (exception instanceof ZodValidationException) {
    const zodError = exception.getZodError();
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      error: REASON[400]!,
      message: 'Los datos enviados no son válidos.',
      details: zodError instanceof ZodError ? zodError.issues : undefined,
    };
  }

  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    let message = exception.message;
    let details: unknown;
    if (typeof response === 'object' && response !== null) {
      if ('message' in response) {
        const m = (response as { message: unknown }).message;
        message = Array.isArray(m) ? m.join(', ') : String(m);
      }
      if ('details' in response) details = (response as { details: unknown }).details;
    }
    return {
      statusCode,
      error: REASON[statusCode] ?? exception.name,
      message,
      ...(details === undefined ? {} : { details }),
    };
  }

  if (isExclusionViolation(exception)) {
    return {
      statusCode: HttpStatus.CONFLICT,
      error: REASON[409]!,
      message: 'El recurso ya está ocupado en ese período o tramo.',
    };
  }

  if (isUniqueViolation(exception)) {
    return {
      statusCode: HttpStatus.CONFLICT,
      error: REASON[409]!,
      message: 'Ya existe un registro con esos datos.',
    };
  }

  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    error: REASON[500]!,
    message: 'Ocurrió un error inesperado.',
  };
}
