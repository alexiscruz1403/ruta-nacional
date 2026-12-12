import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

/** `:id` params are uuids; anything else is a 400 instead of a database error. */
export const UuidPipe = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador inválido.'),
});
