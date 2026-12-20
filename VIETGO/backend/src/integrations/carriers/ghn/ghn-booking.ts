import type { CarrierBookingResult, ContactAddress, NormalizedBookingRequest } from '../interfaces/carrier-adapter.js';
import { QuoteMappingError, type AddressMapping, type CarrierQuoteCatalog, type QuoteCatalog } from '../quote-catalog.js';
import { object, requestAmount } from '../quote-transport.js';
import { ghnIsoEta } from './ghn-eta.js';

const confirmedRejections = new Set([
  'USER_ERR_COMMON',
  'PHONE_INVALID',
  'CLIENT_NOT_OWNER_OF_SHOP',
  'ROUTE_NOT_FOUND_SERVICE',
  'SERVICE_NOT_FOUND_CONFIG_FEE',
]);

const otherBookingCodes = new Set([
  'SERVER_ERROR_COMMON', 'CLIENT_NOT_BELONG_OF_SHOP', 'WARD_IS_INVALID', 'ORDER_NOT_FOUND',
  'RECEIVER_WARD_BLOCKED', 'DUPLICATE_ORDER',
]);

export function isConfirmedBookingRejection(code: unknown): code is string {
  return typeof code === 'string' && confirmedRejections.has(code);
}

export function isKnownBookingCode(code: unknown): code is string {
  return typeof code === 'string' && (confirmedRejections.has(code) || otherBookingCodes.has(code));
}

export function ghnHttpErrorCode(status?: number) {
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? `GHN_HTTP_${status}` : undefined;
}

export function validClientOrderCode(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 50 && value === value.trim() && !/\p{Cc}/u.test(value);
}

function addressFields(contact: ContactAddress, mapping: AddressMapping, side: 'from' | 'to') {
  if (!mapping.ghn) throw new QuoteMappingError();
  const isNew = 'wardId' in mapping.ghn;
  const district = isNew ? undefined : mapping.districtName;
  if (!isNew && !district) throw new QuoteMappingError();

  const locality = district ? [mapping.wardName, district, mapping.provinceName] : [mapping.wardName, mapping.provinceName];
  const fullAddress = [contact.address, ...locality].join(', ');
  if (!contact.name.trim() || contact.name.length > 1024 || !contact.phone.trim() || !contact.address.trim() || fullAddress.length > 1024) {
    throw new RangeError('Invalid GHN booking contact');
  }
  return {
    [`${side}_name`]: contact.name,
    [`${side}_phone`]: contact.phone,
    [`${side}_address`]: fullAddress,
    [`${side}_ward_name`]: mapping.wardName,
    [`${side}_province_name`]: mapping.provinceName,
    [`is_new_${side}_address`]: isNew,
    ...(district ? { [`${side}_district_name`]: district } : {}),
  };
}

function dimension(value: number | null): number {
  if (value === null || !Number.isFinite(value) || value <= 0 || value > 200) {
    throw new RangeError('Invalid GHN booking dimension');
  }
  return Math.ceil(value);
}

export function bookingPayload(catalog: CarrierQuoteCatalog, verified: QuoteCatalog, input: NormalizedBookingRequest) {
  const { sender, receiver, parcel, payer, codAmountVnd } = input.snapshot;
  const service = verified.services.find(s => s.carrier === 'GHN' && s.serviceCode === input.serviceCode);
  // The current snapshot has no per-item measurements required by GHN type 5.
  if (service?.serviceTypeId !== 2 || parcel.weightGrams >= 20_000) throw new QuoteMappingError();

  const cod = requestAmount(codAmountVnd);
  const insurance = parcel.declaredValueVnd === null ? null : requestAmount(parcel.declaredValueVnd);
  if (cod > 50_000_000 || (insurance !== null && insurance > 5_000_000)
    || !Number.isSafeInteger(parcel.weightGrams) || parcel.weightGrams < 1 || (payer !== 'SHOP' && payer !== 'RECEIVER')) {
    throw new RangeError('Invalid GHN booking amount, weight or payer');
  }
  const content = parcel.description.trim();
  const items = parcel.items.map(({ name, quantity }) => {
    if (!name.trim() || name.length > 512 || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new RangeError('Invalid GHN booking item');
    }
    return { name, quantity };
  });
  if ((!content && !items.length) || content.length > 2000) throw new RangeError('Invalid GHN booking content');

  return {
    ...addressFields(sender, catalog.address(verified, sender), 'from'),
    ...addressFields(receiver, catalog.address(verified, receiver), 'to'),
    client_order_code: input.bookingKey,
    service_type_id: service.serviceTypeId,
    payment_type_id: payer === 'SHOP' ? 1 : 2,
    required_note: 'KHONGCHOXEMHANG',
    cod_amount: cod,
    weight: parcel.weightGrams,
    length: dimension(parcel.lengthCm),
    width: dimension(parcel.widthCm),
    height: dimension(parcel.heightCm),
    ...(insurance !== null ? { insurance_value: insurance } : {}),
    ...(content ? { content } : {}),
    ...(items.length ? { items } : {}),
  };
}

export function unresolvedBooking(errorCode: string, reference: string | null = null): CarrierBookingResult {
  return { status: 'UNKNOWN', carrierTrackingCode: null, carrierReference: reference, confirmedShippingFeeVnd: null,
    confirmedTotalFeeVnd: null, rawStatus: null, errorCode };
}

function confirmedFee(value: unknown): string | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
}

function validOrderCode(code: unknown): code is string {
  return typeof code === 'string' && code === code.trim() && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(code);
}

export function bookingResult(httpStatus: number, value: unknown, reference: string): CarrierBookingResult {
  const body = object(value);
  if (httpStatus === 400 && body.code === 400 && body.data === null) {
    const code = body.code_message;
    if (isConfirmedBookingRejection(code)) {
      return { ...unresolvedBooking(code, reference), status: 'FAILED' };
    }
    if (code == null && body.message === 'calculate fee error: calculate service fee error: route not found service') {
      return { ...unresolvedBooking('ROUTE_NOT_FOUND_SERVICE', reference), status: 'FAILED' };
    }
  }
  if (httpStatus !== 200 || body.code !== 200) {
    const code = isKnownBookingCode(body.code_message) ? body.code_message : ghnHttpErrorCode(httpStatus);
    return unresolvedBooking(code ?? 'BOOKING_UNCONFIRMED_RESPONSE', reference);
  }
  const data = object(body.data);
  const code = data.order_code;
  if (!validOrderCode(code)) {
    return unresolvedBooking('BOOKING_INVALID_RESPONSE', reference);
  }

  const fee = data.fee;
  const mainService = fee && typeof fee === 'object' && 'main_service' in fee ? fee.main_service : null;
  return {
    status: 'SUCCESS',
    carrierTrackingCode: code,
    carrierReference: reference,
    confirmedShippingFeeVnd: confirmedFee(mainService),
    confirmedTotalFeeVnd: confirmedFee(data.total_fee),
    confirmedEtaExpectedAt: ghnIsoEta(data.expected_delivery_time),
    rawStatus: null,
    errorCode: null,
  };
}

export function lookupBookingResult(httpStatus: number, value: unknown, reference: string, shopId: number): CarrierBookingResult {
  if (httpStatus === 401 || httpStatus === 403) return unresolvedBooking('CARRIER_LOOKUP_ACCESS_DENIED', reference);
  const body = object(value);
  if (httpStatus === 400 && body.code === 400) {
    if (body.code_message === 'CLIENT_NOT_OWNER_OF_SHOP') return unresolvedBooking('CARRIER_LOOKUP_ACCESS_DENIED', reference);
    const notFound = body.message === 'Đơn hàng không tồn tại'
      || body.message === 'Lỗi gọi API: corev2_tenant_order_detail_by_client_order_code - Đơn hàng không tồn tại';
    if (body.data === null && body.code_message == null && notFound) {
      return unresolvedBooking('BOOKING_LOOKUP_NOT_FOUND', reference);
    }
  }
  if (httpStatus !== 200 || body.code !== 200) return unresolvedBooking('BOOKING_LOOKUP_UNCONFIRMED', reference);

  const data = object(body.data);
  if (typeof data.client_order_code !== 'string' || !validOrderCode(data.order_code)) {
    return unresolvedBooking('BOOKING_INVALID_RESPONSE', reference);
  }
  if (data.client_order_code !== reference || ('shop_id' in data && data.shop_id !== shopId)) {
    return unresolvedBooking('BOOKING_LOOKUP_REFERENCE_MISMATCH', reference);
  }

  const rawStatus = typeof data.status === 'string' && /^[a-z][a-z0-9_]{0,99}$/.test(data.status) ? data.status : null;
  return {
    status: 'SUCCESS',
    carrierTrackingCode: data.order_code,
    carrierReference: reference,
    confirmedShippingFeeVnd: null,
    confirmedTotalFeeVnd: null,
    rawStatus,
    errorCode: null,
  };
}
