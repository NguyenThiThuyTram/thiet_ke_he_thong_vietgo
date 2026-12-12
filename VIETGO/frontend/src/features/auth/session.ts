import { createContext, useContext } from 'react'
import type { UserRole } from '@/app/access'

export interface User {
  id: string
  fullName: string
  email: string
  phone: string | null
  role: UserRole
}

export interface Session {
  user: User
  expiresAt: number
  accessToken: string
}

export const SessionContext = createContext<{
  session: Session | null
  loading: boolean
  login(email: string, password: string): Promise<User>
  logout(): Promise<void>
} | null>(null)

export function useSession() {
  return useContext(SessionContext)
}
