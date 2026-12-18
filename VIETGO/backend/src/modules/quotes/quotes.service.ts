import { Inject, Injectable, Optional } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { PrismaService } from '../../database/prisma.service.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import { GhnAdapter } from '../../integrations/carriers/ghn/ghn.adapter.js';
import { ghnFeeBreakdown } from '../../integrations/carriers/ghn/ghn-fees.js';
import { GhtkAdapter } from '../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { CarrierAdapter, CarrierRateResult, NormalizedRateRequest } from '../../integrations/carriers/interfaces/carrier-adapter.js';
import { QuoteInputDto } from './quote-input.dto.js';
import { dbId, draftContent, expiresAt, feeStatus, isTransactionConflict, money, normalizeResult } from './quote-rules.js';
import { QuoteAddressPolicy } from './catalog/quote-address-policy.js';

@Injectable()
export class QuotesService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService,
    @Inject(GhnAdapter) private readonly ghn: CarrierAdapter,
    @Inject(GhtkAdapter) private readonly ghtk: CarrierAdapter,
    @Optional() @Inject(QuoteAddressPolicy) private readonly addressPolicy?: QuoteAddressPolicy) {}

  async create(userId: string, input: QuoteInputDto) {
    const snapshot: NormalizedRateRequest = { sender: input.sender, receiver: input.receiver, payer: input.payer, codAmountVnd: input.codAmount,
      parcel: { description: input.parcel.description ?? '', weightGrams: input.parcel.weightGrams,
        lengthCm: input.parcel.lengthCm ?? null, widthCm: input.parcel.widthCm ?? null, heightCm: input.parcel.heightCm ?? null,
        declaredValueVnd: input.parcel.declaredValue ?? null, items: (input.parcel.items ?? []).map(i => ({ name: i.name, quantity: i.quantity })) } };
    this.addressPolicy?.validate(snapshot);
    const owner = dbId(userId);
    const cod = money(input.codAmount);
    if (input.parcel.declaredValue != null) money(input.parcel.declaredValue);
    for (const item of input.parcel.items ?? []) if (item.price != null) money(item.price);
    if (input.parcel.weightGrams > 2147483647 || (input.parcel.items ?? []).some(i => i.quantity > 2147483647)
      || [input.parcel.lengthCm, input.parcel.widthCm, input.parcel.heightCm].some(v => v != null && (v > 999999.99 || Math.abs(v * 100 - Math.round(v * 100)) > 0.00001))) {
      throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Dữ liệu vượt độ chính xác lưu trữ D03');
    }
    const carriers = await this.db.carriers.findMany({ where: { carrier_code: { in: ['GHN', 'GHTK'] } } });
    if (carriers.length !== 2) throw new ApiException(503, 'CARRIERS_UNAVAILABLE', 'Thiếu danh mục carrier');
    const occurrenceId = input.occurrenceId === undefined ? undefined : dbId(input.occurrenceId);
    const request = await this.db.$transaction(async tx => {
      if (occurrenceId !== undefined) {
        const id = occurrenceId;
        await tx.$queryRaw`SELECT occurrence_id FROM repeat_occurrences WHERE occurrence_id = ${id} FOR UPDATE`;
        const occurrence = await tx.repeatOccurrences.findUnique({ where: { occurrence_id: id }, include: { relation_repeat_plan_id: true, relation_shipment_id: true } });
        if (!occurrence) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy kỳ gửi');
        if (occurrence.relation_repeat_plan_id.user_id !== owner) throw new ApiException(403, 'FORBIDDEN', 'Không có quyền với kỳ gửi');
        // Booking may exist before shipment_id is linked (the link is only set after SUCCESS).
        const booking = await tx.shipments.findFirst({ where: { booking_status: { in: ['PENDING', 'UNKNOWN', 'SUCCESS'] },
          OR: [ ...(occurrence.shipment_id !== null ? [{ shipment_id: occurrence.shipment_id }] : []),
            ...(occurrence.rate_request_id !== null ? [{ relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { rate_request_id: occurrence.rate_request_id } } }] : []) ] } });
        if (booking || occurrence.occurrence_status !== 'DRAFT_READY') throw new ApiException(409, 'CONFLICT', 'Kỳ gửi đã khóa hoặc không còn bản nháp');
        if (!isDeepStrictEqual(draftContent(occurrence.draft_snapshot), draftContent(input))) throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Dữ liệu không khớp bản nháp hiện tại');
        if (occurrence.rate_request_id !== null) {
          await tx.rates.updateMany({ where: { relation_quote_attempt_id_carrier_id: { rate_request_id: occurrence.rate_request_id } },
            data: { is_available: false } });
        }
      }
      const row = await tx.rateRequests.create({ data: {
        user_id: owner, sender_name: input.sender.name, sender_phone: input.sender.phone, sender_address: input.sender.address,
        sender_province_code: input.sender.provinceCode, sender_ward_code: input.sender.wardCode,
        receiver_name: input.receiver.name, receiver_phone: input.receiver.phone, receiver_address: input.receiver.address,
        receiver_province_code: input.receiver.provinceCode, receiver_ward_code: input.receiver.wardCode,
        payer: input.payer, cod_amount: cod,
        parcels_rate_request_id: { create: { item_description: input.parcel.description, weight_grams: input.parcel.weightGrams,
          length_cm: input.parcel.lengthCm, width_cm: input.parcel.widthCm, height_cm: input.parcel.heightCm,
          declared_value: input.parcel.declaredValue == null ? null : money(input.parcel.declaredValue),
          parcel_items_parcel_id: { create: (input.parcel.items ?? []).map(i => ({ item_name: i.name, quantity: i.quantity, item_price: i.price == null ? null : money(i.price), item_code: i.code })) } } },
        quote_attempts_rate_request_id: { create: carriers.map(c => ({ carrier_id: c.carrier_id, request_status: 'PENDING', is_mock: (c.carrier_code === 'GHN' ? this.ghn : this.ghtk).isMock === true })) },
      }, include: { quote_attempts_rate_request_id: true } });
      if (occurrenceId !== undefined) await tx.repeatOccurrences.update({ where: { occurrence_id: occurrenceId }, data: { rate_request_id: row.rate_request_id, updated_at: new Date() } });
      return row;
    }, { isolationLevel: 'Serializable' }).catch((error: unknown) => {
      if (isTransactionConflict(error)) throw new ApiException(409, 'CONFLICT', 'Bản nháp đã thay đổi đồng thời; hãy tải lại');
      throw error;
    });
    const outcomes = await Promise.all(carriers.map(async carrier => {
      const attempt = request.quote_attempts_rate_request_id.find(a => a.carrier_id === carrier.carrier_id)!;
      const adapter = carrier.carrier_code === 'GHN' ? this.ghn : this.ghtk;
      let result = carrier.is_active ? this.addressPolicy?.preflight(carrier.carrier_code as 'GHN' | 'GHTK', snapshot) ?? await this.call(adapter, snapshot)
        : { status: 'FAILED' as const, rates: [], rawReference: null, errorCode: 'CARRIER_INACTIVE' };
      // TEAM_HANDOVER assigns carrier/service catalogue ownership to the integration owner.
      // Quotes only reads it; an unknown service must not silently create shared catalogue rows.
      const services = await this.db.carrierServices.findMany({ where: { carrier_id: carrier.carrier_id, service_code: { in: result.rates.map(r => r.serviceCode) } } });
      const knownRates = result.rates.filter(r => services.some(s => s.service_code === r.serviceCode));
      if (knownRates.length !== result.rates.length) result = { ...result, rates: knownRates, status: knownRates.length ? 'SUCCESS' : 'INVALID_RESPONSE', errorCode: 'INVALID_RESPONSE' };
      const quotedAt = new Date();
      await this.db.$transaction(async tx => {
        let stillCurrent = true;
        if (occurrenceId !== undefined) {
          await tx.$queryRaw`SELECT occurrence_id FROM repeat_occurrences WHERE occurrence_id = ${occurrenceId} FOR UPDATE`;
          const current = await tx.repeatOccurrences.findUnique({ where: { occurrence_id: occurrenceId } });
          stillCurrent = current?.rate_request_id === request.rate_request_id && current.occurrence_status === 'DRAFT_READY';
        }
        for (const rate of result.rates) {
          const service = services.find(s => s.service_code === rate.serviceCode)!;
          const expiry = expiresAt(quotedAt, rate.carrierExpiresAt ? new Date(rate.carrierExpiresAt) : null);
          await tx.rates.create({ data: { quote_attempt_id: attempt.quote_attempt_id, carrier_id: carrier.carrier_id, service_id: service.service_id,
            carrier_rate_id: rate.carrierRateId, shipping_fee: rate.shippingFeeVnd === null ? null : money(rate.shippingFeeVnd),
            surcharge_fee: rate.surchargeFeeVnd === null ? null : money(rate.surchargeFeeVnd), service_fee: rate.serviceFeeVnd === null ? null : money(rate.serviceFeeVnd),
            total_fee: rate.totalFeeVnd === null ? null : money(rate.totalFeeVnd),
            ...(carrier.carrier_code === 'GHN' && rate.ghnFeeBreakdown ? { ghn_fee_breakdown: rate.ghnFeeBreakdown } : {}),
            fee_data_status: feeStatus([rate.shippingFeeVnd, rate.surchargeFeeVnd, rate.serviceFeeVnd, rate.totalFeeVnd]),
            eta_min_days: rate.etaMinDays, eta_max_days: rate.etaMaxDays, eta_expected_at: rate.etaExpectedAt ? new Date(rate.etaExpectedAt) : null,
            is_available: stillCurrent && rate.available && service.is_active && rate.totalFeeVnd !== null && expiry > quotedAt,
            quoted_at: quotedAt, expires_at: expiry } });
        }
        await tx.quoteAttempts.update({ where: { quote_attempt_id: attempt.quote_attempt_id }, data: { request_status: result.status, error_code: result.errorCode, completed_at: new Date() } });
      });
      return result;
    }));
    if (outcomes.every(r => !['SUCCESS', 'NO_SERVICE'].includes(r.status))) throw new ApiException(503, 'CARRIERS_UNAVAILABLE', 'Không lấy được báo giá từ hai hãng');
    return this.get(userId, request.rate_request_id.toString());
  }

  async call(adapter: CarrierAdapter, snapshot: NormalizedRateRequest): Promise<CarrierRateResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([Promise.resolve().then(() => adapter.getRates(snapshot)),
        new Promise<CarrierRateResult>(resolve => { timer = setTimeout(() => resolve({ status: 'TIMEOUT', rates: [], rawReference: null, errorCode: 'CARRIER_TIMEOUT' }), 10_000); })]);
      return normalizeResult(result);
    } catch { return { status: 'FAILED', rates: [], rawReference: null, errorCode: 'CARRIER_ERROR' }; }
    finally { clearTimeout(timer); }
  }

  async get(userId: string, quoteId: string) {
    const row = await this.db.rateRequests.findUnique({ where: { rate_request_id: dbId(quoteId) }, include: {
      quote_attempts_rate_request_id: { orderBy: { quote_attempt_id: 'asc' }, include: { relation_carrier_id: true,
        rates_quote_attempt_id_carrier_id: { orderBy: { rate_id: 'asc' }, include: { relation_service_id_carrier_id: true } } } } } });
    if (!row) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy báo giá');
    if (row.user_id !== dbId(userId)) throw new ApiException(403, 'FORBIDDEN', 'Không có quyền xem báo giá');
    return { id: row.rate_request_id.toString(), createdAt: row.created_at.toISOString(),
      attempts: row.quote_attempts_rate_request_id.map(a => ({ carrier: a.relation_carrier_id.carrier_code, status: a.request_status, errorCode: a.error_code, isMock: a.is_mock })),
      rates: row.quote_attempts_rate_request_id.flatMap(a => a.rates_quote_attempt_id_carrier_id.map(r => {
        const expiry = expiresAt(r.quoted_at, r.expires_at);
        const breakdown = a.relation_carrier_id.carrier_code === 'GHN' ? ghnFeeBreakdown(r.ghn_fee_breakdown) : undefined;
        return { id: r.rate_id.toString(), carrier: a.relation_carrier_id.carrier_code,
          serviceCode: r.relation_service_id_carrier_id.service_code, serviceName: r.relation_service_id_carrier_id.service_name,
          shippingFee: r.shipping_fee?.toString() ?? null, surchargeFee: r.surcharge_fee?.toString() ?? null,
          serviceFee: r.service_fee?.toString() ?? null, totalFee: r.total_fee?.toString() ?? null, feeDataStatus: r.fee_data_status,
          ...(breakdown ? { ghnFeeBreakdown: breakdown } : {}),
          etaMinDays: r.eta_min_days, etaMaxDays: r.eta_max_days, etaExpectedAt: r.eta_expected_at?.toISOString() ?? null,
          isAvailable: r.is_available && r.total_fee !== null && expiry.getTime() > Date.now() && a.relation_carrier_id.is_active && r.relation_service_id_carrier_id.is_active,
          quotedAt: r.quoted_at.toISOString(), expiresAt: expiry.toISOString() };
      })) };
  }
}
