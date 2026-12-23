import { SetMetadata } from '@nestjs/common';

export const ALLOW_UNVERIFIED = 'auth:allow-unverified';

/**
 * A49: opens one changing route to accounts the committee has not verified.
 * Only for the account's own session and inbox; never for community actions.
 */
export const AllowUnverified = () => SetMetadata(ALLOW_UNVERIFIED, true);
