import { categories, defaultSubject, type ComplaintInput } from './types'

export function validDbId(value: string): boolean {
  if (!/^-?\d+$/.test(value) || value.replace(/^-?0*/, '').length > 19) return false
  const id = BigInt(value)
  return id >= -(2n ** 63n) && id < 2n ** 63n
}

export function normalizeComplaint(input: ComplaintInput): ComplaintInput {
  if (!validDbId(input.shipmentId)) throw new Error('Hãy chọn mã vận đơn hợp lệ từ danh sách.')
  if (!Object.hasOwn(categories, input.category)) throw new Error('Vui lòng chọn loại khiếu nại hợp lệ.')
  const description = input.description.trim()
  const subject = input.subject?.trim()
  if (!description) throw new Error('Vui lòng nhập mô tả khiếu nại.')
  if (subject && [...subject].length > 200) throw new Error('Tiêu đề tối đa 200 ký tự.')
  return { shipmentId: BigInt(input.shipmentId).toString(), category: input.category, ...(subject ? { subject } : {}), description }
}

interface Attempt { key: string; fingerprint: string }
const pendingKey = (scope: string) => `vietgo:complaint:pending:${scope}`
export function pendingAttempt(scope: string): Attempt | null {
  const value = sessionStorage.getItem(pendingKey(scope))
  if (!value) return null
  const record = JSON.parse(value) as Partial<Attempt>
  if (typeof record.key !== 'string' || typeof record.fingerprint !== 'string') throw new Error('Không thể đọc mã lần gửi đã lưu.')
  return { key: record.key, fingerprint: record.fingerprint }
}

export async function reserveAttempt(scope: string, input: ComplaintInput): Promise<string> {
  const normalized = normalizeComplaint(input)
  const canonical = { ...normalized, subject: normalized.subject ?? defaultSubject(normalized.category) }
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([
    canonical.shipmentId, canonical.category, canonical.subject, canonical.description,
  ])))
  const fingerprint = Array.from(new Uint8Array(bytes), (part) => part.toString(16).padStart(2, '0')).join('')
  const record = pendingAttempt(scope)
  if (record) {
    if (record.fingerprint !== fingerprint) throw new Error('Một lần gửi chưa có kết quả. Hãy gửi lại đúng nội dung hoặc đối chiếu danh sách trước khi bắt đầu yêu cầu khác.')
    return record.key
  }
  const key = crypto.randomUUID()
  sessionStorage.setItem(pendingKey(scope), JSON.stringify({ key, fingerprint }))
  return key
}

export function finishAttempt(scope: string, key: string) {
  if (pendingAttempt(scope)?.key === key) sessionStorage.removeItem(pendingKey(scope))
}

const acceptedTypes: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }
export function validateEvidence(file: File, existingCount: number) {
  if (existingCount >= 5) throw new Error('Khiếu nại đã đạt giới hạn 5 chứng từ.')
  if (file.size === 0 || file.size > 5_000_000) throw new Error('File phải có dung lượng từ 1 đến 5.000.000 byte.')
  const name = file.name.normalize('NFKC')
  if ([...name].length > 255 || /[\p{C}<>:"/\\|?*]/u.test(name) || /^[.\s]|\s$/.test(name)) throw new Error('Tên chứng từ không hợp lệ.')
  const type = acceptedTypes[/\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '']
  if (!type || (file.type && type !== file.type)) throw new Error('Chỉ chấp nhận PDF, JPG, JPEG và PNG.')
}
