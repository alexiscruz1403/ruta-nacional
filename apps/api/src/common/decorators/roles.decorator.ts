import { SetMetadata } from '@nestjs/common';
import { type Role } from '@boleteria/shared';

export const ROLES_KEY = 'roles';

/** Restricts an endpoint to the given roles (SPEC §4). Without it any signed in user passes. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
