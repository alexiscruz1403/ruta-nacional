import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Marks an endpoint as public (no access token). Routes are private by default from stage 1. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
