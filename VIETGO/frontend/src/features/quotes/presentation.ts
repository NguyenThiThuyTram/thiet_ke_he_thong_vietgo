import { canSelect, type QuoteResult, type Rate } from './schema'

export const carrierStatusLabels: Record<QuoteResult['attempts'][number]['status'], string> = {
  PENDING: 'Đang lấy báo giá', SUCCESS: 'Đã nhận báo giá', NO_SERVICE: 'Không có dịch vụ',
  FAILED: 'Lấy báo giá thất bại', TIMEOUT: 'Hết thời gian chờ', INVALID_RESPONSE: 'Phản hồi không hợp lệ',
}
export const feeStatusLabels: Record<Rate['feeDataStatus'], string> = {
  COMPLETE: 'Đầy đủ', PARTIAL: 'Chưa đầy đủ', UNAVAILABLE: 'Chưa có dữ liệu',
}
export function quoteNotices(quote: QuoteResult, now: number, canChoose: boolean) {
  const notices: { title: string; message: string; tone: 'info' | 'warning' }[] = []
  const failed = quote.attempts.some(a => ['FAILED', 'TIMEOUT', 'INVALID_RESPONSE'].includes(a.status))
  const noService = quote.attempts.filter(a => a.status === 'NO_SERVICE').length
  const available = quote.rates.some(rate => canSelect(rate, now))
  if (failed) notices.push({ title: 'Kết quả chưa đầy đủ', tone: 'warning', message: canChoose && available
    ? 'Một hãng đang gặp lỗi. Bạn có thể chọn dịch vụ từ báo giá hợp lệ còn lại.'
    : 'Một hãng đang gặp lỗi. Hãy kiểm tra kết quả và lấy báo giá mới nếu chưa có dịch vụ hợp lệ để chọn.' })
  if (noService > 0 && quote.attempts.some(a => a.status === 'SUCCESS')) notices.push({ title: 'Chỉ một hãng có dịch vụ', tone: 'info', message: canChoose && available
    ? 'Hãng còn lại không có dịch vụ phù hợp. Bạn có thể chọn dịch vụ từ báo giá hợp lệ.'
    : 'Hãng còn lại không có dịch vụ phù hợp. Hãy kiểm tra tính khả dụng của báo giá đã nhận.' })
  if (!quote.rates.length) notices.push(noService === 2
    ? { title: 'Không có dịch vụ phù hợp', tone: 'info', message: 'Cả hai hãng không có dịch vụ phù hợp. Bạn có thể sửa thông tin và lấy báo giá mới.' }
    : { title: 'Chưa có báo giá để chọn', tone: 'warning', message: 'Kết quả hiện chưa có báo giá hợp lệ. Hãy lấy báo giá mới.' })
  else if (!available) notices.push({ title: 'Không có báo giá khả dụng', tone: 'warning', message: 'Các báo giá hiện không khả dụng, thiếu phí cần thiết hoặc đã hết hạn. Hãy lấy báo giá mới.' })
  return notices
}
