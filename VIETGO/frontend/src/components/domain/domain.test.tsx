import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BookingStatusBadge, ComplaintStatusBadge, ShippingFeeBreakdown, ShipmentStatusBadge, TrackingTimeline } from './index'

describe('domain presentation', () => {
  it('distinguishes missing fees from zero', () => {
    render(<ShippingFeeBreakdown lines={[{ label: 'Phí dịch vụ', amount: null }, { label: 'Phụ phí', amount: 0 }]} total={null} />)
    expect(screen.getAllByText('Chưa có dữ liệu')).toHaveLength(2)
    expect(screen.getByText('0 đ')).toBeInTheDocument()
  })

  it('keeps booking, shipment and provisional complaint statuses distinct', () => {
    render(<><BookingStatusBadge status="UNKNOWN" /><ShipmentStatusBadge status="NEW_CODE" /><ComplaintStatusBadge status="IN_REVIEW" /></>)
    expect(screen.getByText('Đang xác minh kết quả')).toBeInTheDocument()
    expect(screen.getByText('Chưa nhận diện: NEW_CODE')).toBeInTheDocument()
    expect(screen.getByText('Đang xem xét')).toBeInTheDocument()
    expect(screen.getByText('Tạm thời · D02')).toBeInTheDocument()
  })

  it('shows an explicit empty tracking history', () => {
    render(<TrackingTimeline events={[]} />)
    expect(screen.getByText('Chưa có lịch sử cập nhật')).toBeInTheDocument()
  })
})
