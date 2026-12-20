import type { Carrier, Shipment } from '../complaints/types'

export interface DashboardSummary {
  openComplaintCount: number; reviewComplaintCount: number; waitingCarrierCount: number; mockQuoteShipmentCount: number
  shipmentCount: number; pendingBookingCount: number; unknownBookingCount: number; integrationErrorCount: number }
export interface IntegrationIssue {
  carrier: Carrier; operation: 'QUOTE' | 'BOOKING' | 'TRACKING' | 'COMPLAINT'
  originalCode?: string | null; mockQuote?: boolean
  code: string; message: string; occurredAt: string; referenceId: string | null
}
export interface Contact { name: string; phone: string; address: string; provinceCode: string; wardCode: string }
export interface BookingAttempt {
  id: string; attemptNo: number; status: Shipment['bookingStatus']; carrierReference: string | null
  errorCode: string | null; attemptedAt: string; completedAt: string | null
}
export interface ShipmentDetail extends Shipment {
  ownerUserId: string; quoteRequestId: string; sender: Contact; receiver: Contact
  parcel: { description?: string | null; weightGrams: number; lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null; declaredValue?: string | null; items?: { name: string; quantity: number; price?: string | null; code?: string | null }[] }
  payer: 'SHOP' | 'RECEIVER'
  selectedRate: { id: string; carrier: Carrier; serviceCode: string; serviceName: string; shippingFee: string | null; surchargeFee: string | null; serviceFee: string | null; totalFee: string | null }
  cod: { shipmentId: string; amount: string; dataStatus: string; status: string | null; carrierStatus: string | null; source: string | null; updatedAt: string | null }
  tracking: { shipmentId: string; shipmentStatus: Shipment['shipmentStatus']; statusUpdatedAt: string | null; syncStatus: string | null; lastCheckedAt: string | null; lastError: string | null }
  bookingAttempts: BookingAttempt[]; updatedAt: string | null
}
export type VerificationInput = { method: 'CARRIER_LOOKUP' } | {
  method: 'MANUAL_EVIDENCE'; confirmedOutcome: 'SUCCESS' | 'FAILED'; carrierTrackingCode?: string; carrierReference?: string; evidenceNote: string
}
export interface MonitoringContext {
  ownerName: string
  verifications: { adminUserId: string; attemptNo: number; method: VerificationInput['method']; result: VerificationResult['verificationStatus']
    verifiedAt: string; reference: string | null; note: string | null }[]
}
export interface VerificationResult {
  verificationStatus: 'CONFIRMED_CREATED' | 'CONFIRMED_NOT_CREATED' | 'UNRESOLVED'
  method: VerificationInput['method']; shipment: ShipmentDetail; verifiedAt: string; evidenceReference: string | null; message: string
}
