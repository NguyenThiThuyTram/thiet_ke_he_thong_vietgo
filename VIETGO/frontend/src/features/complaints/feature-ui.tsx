import { Fragment, useId, type ReactNode } from 'react'
import { Alert, Badge, ErrorState, Label, Pagination, Spinner } from '@/components/ui'
import { env } from '@/config/env'
import type { ApiRequestOptions } from '@/services/api-client'
import { errorText } from './feature-utils'
import type { Page } from './types'

export interface FeatureSession { userId: string; sessionKey: string }
export interface FeatureScope { key: readonly string[]; userId: string }
export type DownloadBlob = (path: string, options?: ApiRequestOptions) => Promise<Blob>
export interface FeatureProps { session?: FeatureSession | null; downloadBlob?: DownloadBlob }

export function FeatureBoundary({ session, children }: FeatureProps & { children: (scope: FeatureScope) => ReactNode }) {
  if (env.apiMode === 'api' && !session) return <Alert title="Cần đăng nhập" tone="warning">Đăng nhập để xem dữ liệu VietGo.</Alert>
  const scope = { key: ['vietgo-operations', env.apiMode, session?.sessionKey ?? 'demo', session?.userId ?? 'demo'], userId: session?.userId ?? 'demo' }
  return <Fragment key={JSON.stringify(scope.key)}>
    {env.apiMode === 'mock' && <Badge className="mb-3" tone="warning">Demo · Dữ liệu mô phỏng</Badge>}
    {children(scope)}
  </Fragment>
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return <div><Label htmlFor={id}>{label}</Label>{children(id, hintId)}{hint && <p id={hintId} className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>
}

export function LoadState({ error, loading, retry }: { error: unknown; loading: boolean; retry: () => void }) {
  return loading ? <Spinner /> : error ? <ErrorState description={errorText(error)} onRetry={retry} /> : null
}

export function ResultPagination({ data, onChange }: { data: Page<unknown>; onChange: (page: number) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted-foreground">Tổng cộng {data.total}</span><Pagination page={data.page} totalPages={Math.max(1, Math.ceil(data.total / data.pageSize))} onPageChange={onChange} /></div>
}

