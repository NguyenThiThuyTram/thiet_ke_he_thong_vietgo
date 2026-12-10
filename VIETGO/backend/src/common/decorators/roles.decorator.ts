import { SetMetadata } from '@nestjs/common';

export type Role = 'USER' | 'ADMIN';
export const ROLES_KEY = 'vietgo:roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
