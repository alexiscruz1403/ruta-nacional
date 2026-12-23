import { type Role } from '@boleteria/shared';

/** What the access token carries and the guards attach to the request. */
export interface RequestUser {
  id: string;
  role: Role;
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  /** Date of issue in seconds, added when signing. */
  iat?: number;
}
