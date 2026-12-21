import { apiClient } from '@/services/api-client'
import type { QuoteInput } from '@/features/quotes/schema'

type Contact = Omit<QuoteInput['sender'], 'provinceCode' | 'wardCode'> &
  Partial<Pick<QuoteInput['sender'], 'provinceCode' | 'wardCode'>>
type Draft = Omit<QuoteInput, 'occurrenceId' | 'sender' | 'receiver'> & { sender: Contact; receiver: Contact }
export type Template = Draft & { id: string; name: string; isActive: boolean }
type PlanInput = { templateId: string; name: string; frequency: 'WEEKLY' | 'MONTHLY'; startDate: string; endDate?: string;
  dayOfWeek?: number; dayOfMonth?: number }
export type Plan = Omit<PlanInput, 'endDate' | 'dayOfWeek' | 'dayOfMonth'> & {
  id: string; status: 'ACTIVE' | 'PAUSED' | 'ENDED'; nextRunDate: string | null;
  endDate: string | null; dayOfWeek: number | null; dayOfMonth: number | null;
}
export type Occurrence = { id: string; draft: Draft; planId: string; scheduledFor: string;
  status: 'DRAFT_READY' | 'SKIPPED' | 'SHIPMENT_CREATED'; rateRequestId: string | null; shipmentId: string | null }
type Page<T> = { items: T[]; page: number; pageSize: number; total: number }

const base = '/repeatbox'
const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const path = (resource: string, id: string) => `${base}/${resource}/${encodeURIComponent(id)}`

export const repeatBoxApi = {
  overview: (signal?: AbortSignal) => apiClient.request<{due: (Occurrence & {planName: string})[]; upcoming: Plan[]; today: string; pausedCount: number}>(base + '/overview', {signal}),
  template: (id: string, signal?: AbortSignal) => apiClient.request<Template>(path('templates', id), {signal}),
  plan: (id: string, signal?: AbortSignal) => apiClient.request<Plan>(path('plans', id), {signal}),
  templates: (page: number, signal?: AbortSignal) => apiClient.request<Page<Template>>(base + '/templates?page=' + page, { signal }),
  plans: (page: number, signal?: AbortSignal) => apiClient.request<Page<Plan>>(base + '/plans?page=' + page, { signal }),
  occurrences: (id: string, page: number, signal?: AbortSignal) => apiClient.request<Page<Occurrence>>(path('plans', id) + '/occurrences?page=' + page, { signal }),
  occurrence: (id: string, signal?: AbortSignal) => apiClient.request<Occurrence>(path('occurrences', id), { signal }),
  saveTemplate: (body: Draft & { name: string }, id?: string) => apiClient.request<Template>(id ? path('templates', id) : base + '/templates', json(id ? 'PUT' : 'POST', body)),
  savePlan: (body: PlanInput, id?: string) => apiClient.request<Plan>(id ? path('plans', id) : base + '/plans', json(id ? 'PUT' : 'POST', body)),
  planStatus: (id: string, status: 'ACTIVE' | 'PAUSED') => apiClient.request<Plan>(path('plans', id) + '/status', json('PATCH', { status })),
  draft: (id: string, body: Draft) => apiClient.request<Occurrence>(path('occurrences', id) + '/draft', json('PUT', body)),
  skip: (id: string) => apiClient.request<Occurrence>(path('occurrences', id) + '/skip', { method: 'POST' }),
}

export function quoteFromDraft(input: Draft): QuoteInput {
  function contact(value: Contact): QuoteInput['sender'] {
    return { ...value, provinceCode: value.provinceCode ?? '', wardCode: value.wardCode ?? '' }
  }
  return { sender: contact(input.sender), receiver: contact(input.receiver), parcel: input.parcel, codAmount: input.codAmount, payer: input.payer }
}
