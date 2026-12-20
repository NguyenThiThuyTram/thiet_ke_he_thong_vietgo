import { errorText } from './feature-utils'
import { complaintService } from './service'
import { validateEvidence } from './submission'
import type { Evidence } from './types'

export interface UploadReport {
  sent: string[]
  failed: { file: File; reason: string }[]
}

export function selectFiles(current: File[], incoming: File[]) {
  const files = [...current]
  const errors: string[] = []
  for (const file of incoming) {
    try {
      if (files.some(item => item.name === file.name)) throw new Error('Tên tệp đã được chọn.')
      validateEvidence(file, files.length)
      files.push(file)
    } catch (error) {
      errors.push(file.name + ' · ' + errorText(error))
    }
  }
  return { files, errors }
}

// A lost HTTP response may still have committed the file. Check the server before retrying.
export async function uploadBatch(id: string, files: File[], existing: Evidence[], progress: (index: number) => void) {
  const report: UploadReport = { sent: [], failed: [] }
  let count = existing.length
  for (const [index, file] of files.entries()) {
    progress(index + 1)
    try {
      if (!existing.some(item => item.fileName === file.name && Number(item.fileSizeBytes) === file.size)) {
        await complaintService.upload(id, file, '', count)
        count++
      }
      report.sent.push(file.name)
    } catch (error) {
      report.failed.push({ file, reason: errorText(error) ?? "Không thể xác nhận tệp." })
    }
  }
  return report
}
