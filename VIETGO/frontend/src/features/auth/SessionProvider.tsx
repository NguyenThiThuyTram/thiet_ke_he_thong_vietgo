import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { env } from '@/config/env'
import { apiClient, ApiError, setAuthTokenProvider } from '@/services/api-client'
import { SessionContext, type Session, type User } from './session'

const storageKey = 'vietgo:session:v1'
const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

function storeSession(session: Session | null) {
  try {
    if (session) sessionStorage.setItem(storageKey, JSON.stringify(session))
    else sessionStorage.removeItem(storageKey)
  } catch { /* The in-memory session still works. */ }
}

function restore(): Session | null {
  if (env.apiMode === 'mock') return null
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Session | null
    if (value && typeof value.accessToken === 'string' && typeof value.expiresAt === 'number' && value.expiresAt > Date.now()) return value
  } catch { /* A session can be recreated at sign-in. */ }
  return null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [restored] = useState(restore)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(restored))
  const apply = useCallback((next: Session | null) => {
    setAuthTokenProvider(next ? () => Date.now() < next.expiresAt ? next.accessToken : null : undefined)
    storeSession(next)
    queryClient.clear()
    setSession(next)
  }, [queryClient])

  useEffect(() => {
    if (!restored) return
    const controller = new AbortController()
    void apiClient.request<User>('/users/me', { headers: { Authorization: 'Bearer ' + restored.accessToken }, signal: controller.signal })
      .then(user => { if (!controller.signal.aborted) apply({ ...restored, user }) })
      .catch(error => { if (!controller.signal.aborted && error instanceof ApiError && error.status === 401) apply(null) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [apply, restored])

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(() => apply(null), Math.max(0, session.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [apply, session])

  async function login(email: string, password: string) {
    const result = await apiClient.request<{ accessToken: string; expiresInSeconds: number; user: User }>('/auth/login', json({ email, password }))
    apply({ accessToken: result.accessToken, user: result.user, expiresAt: Date.now() + result.expiresInSeconds * 1000 })
    return result.user
  }

  async function logout() {
    // The D08 logout endpoint does not revoke JWTs. Local sign-out takes effect immediately.
    const request = apiClient.request<void>('/auth/logout', { method: 'POST' })
    apply(null)
    await request.catch(() => undefined)
  }

  return <SessionContext.Provider value={{ session, loading, login, logout }}>{children}</SessionContext.Provider>
}
