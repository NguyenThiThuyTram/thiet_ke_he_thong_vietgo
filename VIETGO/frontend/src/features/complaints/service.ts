import { env } from '@/config/env'
import { apiClient } from '@/services/api-client'
import { demoComplaints, demoPage, demoShipments } from './demo'
import type { DownloadBlob } from './feature-ui'
import { normalizeComplaint, validateEvidence } from './submission'
import type { ActionInput, CarrierUpdate, Complaint, ComplaintDetail, ComplaintInput, ComplaintStatus, Evidence, History, Page, Shipment } from './types'

export const jsonPost = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const idPath = encodeURIComponent

export const complaintService = {
  async list(admin: boolean, page: number, status?: ComplaintStatus, signal?: AbortSignal) {
    if (env.apiMode === 'mock') return demoComplaints.list(page, admin ? status : undefined)
    const query = new URLSearchParams({ page: String(page), pageSize: '20' })
    if (admin && status) query.set('status', status)
    return apiClient.request<Page<Complaint>>(`${admin ? '/admin/complaints' : '/complaints'}?${query}`, { signal })
  },
  async detail(id: string, signal?: AbortSignal) {
    return env.apiMode === 'mock' ? demoComplaints.detail(id) : apiClient.request<ComplaintDetail>(`/complaints/${idPath(id)}`, { signal })
  },
  async shipments(page: number, signal?: AbortSignal) {
    return env.apiMode === 'mock' ? demoPage(demoShipments, page, 10) : apiClient.request<Page<Shipment>>(`/shipments?page=${page}&pageSize=10`, { signal })
  },
  async create(input: ComplaintInput, key: string) {
    const body = normalizeComplaint(input)
    if (env.apiMode === 'mock') return demoComplaints.create(body, key)
    const options = jsonPost(body)
    return apiClient.request<Complaint>('/complaints', { ...options, headers: { ...options.headers, 'Idempotency-Key': key } })
  },
  async update(id: string, message: string) {
    return env.apiMode === 'mock' ? demoComplaints.update(id, message) : apiClient.request<History>(`/complaints/${idPath(id)}/updates`, jsonPost({ message }))
  },
  async upload(id: string, file: File, note: string, existingCount: number) {
    validateEvidence(file, existingCount)
    if (env.apiMode === 'mock') return demoComplaints.upload(id, file, note)
    const body = new FormData()
    body.append('file', file)
    if (note.trim()) body.append('note', note.trim())
    return apiClient.request<Evidence>(`/complaints/${idPath(id)}/evidence`, { method: 'POST', body })
  },
  async download(id: string, evidenceId: string, requestBlob?: DownloadBlob) {
    if (env.apiMode === 'mock') return demoComplaints.download(id, evidenceId)
    if (!requestBlob) throw new Error('Tải chứng từ cần hỗ trợ Blob có xác thực trong HTTP client chung.')
    return requestBlob(`/complaints/${idPath(id)}/evidence/${idPath(evidenceId)}`, { headers: { Accept: 'application/octet-stream' } })
  },
  async act(id: string, input: ActionInput) {
    return env.apiMode === 'mock' ? demoComplaints.act(id, input) : apiClient.request<ComplaintDetail>(`/admin/complaints/${idPath(id)}/actions`, jsonPost(input))
  },
  manualForward(id: string, input: { channel: string; message: string; contactedAt: string; reference?: string }) {
    return apiClient.request<ComplaintDetail>(`/admin/complaints/${idPath(id)}/manual-forward`, jsonPost(input))
  },
  async carrierUpdate(id: string, input: CarrierUpdate) {
    return env.apiMode === 'mock' ? demoComplaints.carrierUpdate(id, input) : apiClient.request<History>(`/admin/complaints/${idPath(id)}/carrier-updates`, jsonPost(input))
  },
}
