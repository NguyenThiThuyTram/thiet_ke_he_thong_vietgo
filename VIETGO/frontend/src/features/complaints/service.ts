import { apiClient } from '@/services/api-client'
import type { DownloadBlob } from './feature-ui'
import { normalizeComplaint, validateEvidence } from './submission'
import type { ActionInput, CarrierUpdate, Complaint, ComplaintDetail, ComplaintInput, ComplaintStatus, Evidence, History, Page, Shipment } from './types'

export const jsonPost = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const idPath = encodeURIComponent

export const complaintService = {
  async list(admin: boolean, page: number, status?: ComplaintStatus, signal?: AbortSignal, q?: string) {
    const query = new URLSearchParams({ page: String(page), pageSize: '20' })
    if (q?.trim()) query.set('q', q.trim())
    if (status) query.set('status', status)
    return apiClient.request<Page<Complaint>>(`${admin ? '/admin/complaints' : '/complaints'}?${query}`, { signal })
  },
  async detail(id: string, signal?: AbortSignal) {
    return apiClient.request<ComplaintDetail>(`/complaints/${idPath(id)}`, { signal })
  },
  async shipments(page: number, signal?: AbortSignal) {
    return apiClient.request<Page<Shipment>>(`/shipments?page=${page}&pageSize=10`, { signal })
  },
  async create(input: ComplaintInput, key: string) {
    const body = normalizeComplaint(input)
    const options = jsonPost(body)
    return apiClient.request<Complaint>('/complaints', { ...options, headers: { ...options.headers, 'Idempotency-Key': key } })
  },
  async update(id: string, message: string) {
    return apiClient.request<History>(`/complaints/${idPath(id)}/updates`, jsonPost({ message }))
  },
  async upload(id: string, file: File, note: string, existingCount: number) {
    validateEvidence(file, existingCount)
    const body = new FormData()
    body.append('file', file)
    if (note.trim()) body.append('note', note.trim())
    return apiClient.request<Evidence>(`/complaints/${idPath(id)}/evidence`, { method: 'POST', body })
  },
  async download(id: string, evidenceId: string, requestBlob?: DownloadBlob) {
    if (!requestBlob) throw new Error('Tải chứng từ cần hỗ trợ Blob có xác thực trong HTTP client chung.')
    return requestBlob(`/complaints/${idPath(id)}/evidence/${idPath(evidenceId)}`, { headers: { Accept: 'application/octet-stream' } })
  },
  async act(id: string, input: ActionInput) {
    return apiClient.request<ComplaintDetail>(`/admin/complaints/${idPath(id)}/actions`, jsonPost(input))
  },
  decide(id: string, resolutionId: string, decision: 'CONFIRM' | 'REOPEN', reason?: string) {
    return apiClient.request<ComplaintDetail>('/complaints/' + idPath(id) + '/resolution-decisions',
      jsonPost({ resolutionId, decision, reason }))
  },
  forward(id: string) {
    return apiClient.request<Complaint>(`/admin/complaints/${idPath(id)}/forward`, { method: 'POST' })
  },
  manualForward(id: string, input: { outcome: 'SENT' | 'FAILED' | 'UNKNOWN'; verification?: boolean; channel: string; message: string; contactedAt: string; reference?: string }) {
    return apiClient.request<ComplaintDetail>(`/admin/complaints/${idPath(id)}/manual-forward`, jsonPost(input))
  },
  async carrierUpdate(id: string, input: CarrierUpdate) {
    return apiClient.request<History>(`/admin/complaints/${idPath(id)}/carrier-updates`, jsonPost(input))
  },
}
