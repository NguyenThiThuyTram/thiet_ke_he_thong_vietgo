// Route metadata only in M01. Real authentication and authorization are not implemented.
export type UserRole = 'USER' | 'ADMIN'
export type Portal = 'public' | 'shop' | 'admin'

export const portalAccess: Record<Portal, readonly UserRole[]> = {
  public: ['USER', 'ADMIN'],
  shop: ['USER', 'ADMIN'],
  admin: ['ADMIN'],
}

export function canAccessPortal(role: UserRole, portal: Portal): boolean {
  return portalAccess[portal].includes(role)
}
