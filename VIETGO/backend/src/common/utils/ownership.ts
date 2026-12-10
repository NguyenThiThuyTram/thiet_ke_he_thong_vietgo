import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../guards/jwt-auth.guard.js';

/** A module must opt into ADMIN access explicitly; this helper checks exact ownership. */
export function assertOwnedByUser(user: AuthenticatedUser, ownerUserId: string | bigint): void {
  if (user.id !== String(ownerUserId)) throw new ForbiddenException('Bạn không có quyền truy cập tài nguyên này');
}
