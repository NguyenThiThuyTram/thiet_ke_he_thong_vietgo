import type { BookingStatus, ShipmentStatus } from '@/components/domain'
import type { GhnFeeBreakdown } from './ghn-fees'

export type DbId = string
export type Money = string
export type CarrierCode = 'GHN' | 'GHTK'
export type Payer = 'SHOP' | 'RECEIVER'
export type { BookingStatus, ShipmentStatus }

export interface ContactAddress {
  name: string
  phone: string
  address: string
  provinceCode: string
  wardCode: string
}

export interface Parcel {
  description?: string | null
  weightGrams: number
  lengthCm?: number | null
  widthCm?: number | null
  heightCm?: number | null
  declaredValue?: Money | null
  items?: { name: string; quantity: number; price?: Money | null; code?: string | null }[]
}

export interface QuoteInput {
  sender: ContactAddress
  receiver: ContactAddress
  parcel: Parcel
  payer: Payer
  codAmount: Money
  occurrenceId?: DbId
}

export interface Rate {
  id: DbId
  carrier: CarrierCode
  serviceCode: string
  serviceName: string
  shippingFee: Money | null
  surchargeFee: Money | null
  serviceFee: Money | null
  totalFee: Money | null
  ghnFeeBreakdown?: GhnFeeBreakdown
  feeDataStatus: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE'
  etaMinDays: number | null
  etaMaxDays: number | null
  etaExpectedAt: string | null
  isAvailable: boolean
  quotedAt: string
  expiresAt: string | null
}

export interface QuoteResult {
  id: DbId
  rates: Rate[]
  attempts: {
    carrier: CarrierCode
    status: 'PENDING' | 'SUCCESS' | 'NO_SERVICE' | 'FAILED' | 'TIMEOUT' | 'INVALID_RESPONSE'
    errorCode: string | null
    isMock: boolean
  }[]
  createdAt: string
}

/** Local handoff from Quote. V1 GET quote returns rates but does not return the input snapshot. */
export interface BookingQuote {
  input: QuoteInput
  result: QuoteResult
}

export interface BookingInput {
  rateId: DbId
  bookingKey: string
  occurrenceId?: DbId
}

export interface Shipment {
  id: DbId
  vietgoTrackingCode: string
  carrierTrackingCode: string | null
  carrier: CarrierCode
  rateId: DbId
  bookingKey: string
  bookingStatus: BookingStatus
  shipmentStatus: ShipmentStatus | null
  confirmedShippingFee: Money | null
  confirmedTotalFee: Money | null
  codAmount: Money
  statusUpdatedAt: string | null
  createdAt: string
}

export interface CodInfo {
  shipmentId: DbId
  amount: Money
  dataStatus: 'NOT_APPLICABLE' | 'PENDING' | 'AVAILABLE' | 'UNSUPPORTED' | 'ERROR'
  status: string | null
  carrierStatus: string | null
  source: string | null
  updatedAt: string | null
}

export interface TrackingSummary {
  shipmentId: DbId
  shipmentStatus: ShipmentStatus | null
  statusUpdatedAt: string | null
  syncStatus: string | null
  lastCheckedAt: string | null
  lastError: string | null
}

export interface BookingAttemptSummary {
  id: DbId
  attemptNo: number
  status: BookingStatus
  carrierReference: string | null
  errorCode: string | null
  apiDiagnostic?: { httpStatus: number | null; responseCode: number | null }
  attemptedAt: string
  completedAt: string | null
}

export interface ShipmentDetail extends Shipment {
  confirmedEtaExpectedAt?: string | null
  ownerUserId: DbId
  quoteRequestId: DbId
  sender: ContactAddress
  receiver: ContactAddress
  parcel: Parcel
  payer: Payer
  selectedRate: Rate
  cod: CodInfo
  tracking: TrackingSummary
  bookingAttempts: BookingAttemptSummary[]
  updatedAt: string | null
}

export interface ShipmentFilters {
  page: number
  pageSize: number
  carrier?: CarrierCode
  shipmentStatus?: ShipmentStatus
  createdFrom?: string
  createdTo?: string
}

export interface PageShipments {
  items: Shipment[]
  page: number
  pageSize: number
  total: number
}
