import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toApiError } from './http-exception.filter';

describe('toApiError', () => {
  it('keeps the status and message of HTTP exceptions', () => {
    expect(toApiError(new NotFoundException('No existe.'))).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'No existe.',
    });
  });

  it('passes through details', () => {
    const error = new BadRequestException({ message: 'Mal.', details: { field: 'x' } });
    expect(toApiError(error)).toMatchObject({ statusCode: 400, details: { field: 'x' } });
  });

  it('maps a Prisma unique violation (P2002) to 409', () => {
    expect(toApiError({ code: 'P2002', meta: {} })).toMatchObject({ statusCode: 409 });
  });

  it('maps a nested Postgres exclusion violation (23P01) to 409', () => {
    const error = {
      code: 'P2010',
      meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
    };
    expect(toApiError(error)).toMatchObject({
      statusCode: 409,
      message: 'El recurso ya está ocupado en ese período o tramo.',
    });
  });

  it('hides unknown errors behind a 500', () => {
    expect(toApiError(new Error('boom'))).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Ocurrió un error inesperado.',
    });
  });
});
