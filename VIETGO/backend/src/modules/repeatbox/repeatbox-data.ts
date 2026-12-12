import type { Prisma, RepeatOccurrences, RepeatPlans, ShipmentTemplates } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import { money } from '../quotes/quote-rules.js';
import { dateLabel } from './repeatbox-calendar.js';
import type { DraftDto, TemplateDto } from './repeatbox.dto.js';

function draftParcel(parcel: DraftDto['parcel']) {
  return {
    description: parcel.description ?? null, weightGrams: parcel.weightGrams, lengthCm: parcel.lengthCm ?? null,
    widthCm: parcel.widthCm ?? null, heightCm: parcel.heightCm ?? null, declaredValue: parcel.declaredValue ?? null,
    items: (parcel.items ?? []).map(item => ({ name: item.name, quantity: item.quantity, price: item.price ?? null, code: item.code ?? null })),
  };
}

export function draftSnapshot(input: DraftDto) {
  const parcel = draftParcel(input.parcel);
  if (parcel.weightGrams > 2147483647 || parcel.items.some(item => item.quantity > 2147483647)
    || [parcel.lengthCm, parcel.widthCm, parcel.heightCm].some(value =>
      value !== null && (value > 999999.99 || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001))) {
    throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Dữ liệu kiện hàng vượt giới hạn lưu trữ');
  }
  if (parcel.declaredValue !== null) money(parcel.declaredValue);
  for (const item of parcel.items) if (item.price !== null) money(item.price);
  return { sender: { ...input.sender }, receiver: { ...input.receiver }, parcel, payer: input.payer, codAmount: money(input.codAmount).toString() };
}

export function templateFields(input: TemplateDto) {
  const { sender, receiver, parcel, payer, codAmount } = draftSnapshot(input);
  return {
    template_name: input.name,
    sender_name: sender.name, sender_phone: sender.phone, sender_address: sender.address,
    sender_province_code: sender.provinceCode ?? null, sender_ward_code: sender.wardCode ?? null,
    receiver_name: receiver.name, receiver_phone: receiver.phone, receiver_address: receiver.address,
    receiver_province_code: receiver.provinceCode ?? null, receiver_ward_code: receiver.wardCode ?? null,
    item_description: parcel.description, weight_grams: parcel.weightGrams, length_cm: parcel.lengthCm,
    width_cm: parcel.widthCm, height_cm: parcel.heightCm, items_snapshot: parcel.items,
    declared_value: parcel.declaredValue === null ? null : money(parcel.declaredValue), payer, cod_amount: money(codAmount),
  };
}

export function templateDraft(row: ShipmentTemplates) {
  function contact(side: 'sender' | 'receiver') {
    const provinceCode = row[`${side}_province_code`];
    const wardCode = row[`${side}_ward_code`];
    return { name: row[`${side}_name`], phone: row[`${side}_phone`], address: row[`${side}_address`],
      ...(provinceCode === null ? {} : { provinceCode }), ...(wardCode === null ? {} : { wardCode }) };
  }
  return {
    sender: contact('sender'), receiver: contact('receiver'), payer: row.payer, codAmount: row.cod_amount.toString(),
    parcel: { description: row.item_description, weightGrams: row.weight_grams, lengthCm: row.length_cm?.toNumber() ?? null,
      widthCm: row.width_cm?.toNumber() ?? null, heightCm: row.height_cm?.toNumber() ?? null,
      declaredValue: row.declared_value?.toString() ?? null, items: Array.isArray(row.items_snapshot) ? row.items_snapshot as Prisma.InputJsonArray : [] },
  };
}

export function templateView(row: ShipmentTemplates) {
  return { id: row.template_id.toString(), name: row.template_name, isActive: row.is_active, ...templateDraft(row) };
}

export function planView(row: RepeatPlans) {
  return { id: row.repeat_plan_id.toString(), templateId: row.template_id.toString(), name: row.plan_name, frequency: row.frequency,
    dayOfWeek: row.day_of_week, dayOfMonth: row.day_of_month, startDate: dateLabel(row.start_date), endDate: dateLabel(row.end_date),
    nextRunDate: dateLabel(row.next_run_date), status: row.plan_status };
}

export function occurrenceView(row: RepeatOccurrences) {
  return { id: row.occurrence_id.toString(), planId: row.repeat_plan_id.toString(), scheduledFor: dateLabel(row.scheduled_for),
    status: row.occurrence_status, draft: row.draft_snapshot, rateRequestId: row.rate_request_id?.toString() ?? null, shipmentId: row.shipment_id?.toString() ?? null };
}
