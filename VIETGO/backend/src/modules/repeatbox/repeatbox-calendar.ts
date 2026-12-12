import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { PlanDto } from './repeatbox.dto.js';

const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });

export function vietnamToday() {
  return new Date(formatter.format(new Date()) + 'T00:00:00.000Z');
}

export const dateLabel = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

export function addDays(date: Date, count: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + count);
  return result;
}

export function latestDate(first: Date, second: Date) { return first >= second ? first : second; }

function dayInMonth(date: Date, monthOffset: number, day: number) {
  const target = new Date(date);
  target.setUTCMonth(date.getUTCMonth() + monthOffset, 1);
  const last = new Date(target);
  last.setUTCMonth(target.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, last.getUTCDate()));
  return target;
}

export function nextRunDate(start: Date, schedule: {
  frequency: string; day_of_week: number | null; day_of_month: number | null; end_date: Date | null;
}) {
  let next: Date | null = null;
  if (schedule.frequency === 'WEEKLY' && schedule.day_of_week !== null) {
    const weekday = start.getUTCDay() || 7;
    next = addDays(start, (schedule.day_of_week - weekday + 7) % 7);
  } else if (schedule.frequency === 'MONTHLY' && schedule.day_of_month !== null) {
    const thisMonth = dayInMonth(start, 0, schedule.day_of_month);
    next = thisMonth >= start ? thisMonth : dayInMonth(start, 1, schedule.day_of_month);
  }
  return next && (!schedule.end_date || next <= schedule.end_date) ? next : null;
}

function dateInput(value: string) {
  const result = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(result.getTime()) || dateLabel(result) !== value) {
    throw new ApiException(422, 'INVALID_PLAN_SCHEDULE', 'Ngày của kế hoạch không hợp lệ');
  }
  return result;
}

export function scheduleOf(input: PlanDto) {
  const start_date = dateInput(input.startDate);
  const end_date = input.endDate ? dateInput(input.endDate) : null;
  const weekly = input.frequency === 'WEEKLY';
  if ((weekly ? !input.dayOfWeek || input.dayOfMonth !== undefined : !input.dayOfMonth || input.dayOfWeek !== undefined)
    || (end_date && end_date < start_date)) {
    throw new ApiException(422, 'INVALID_PLAN_SCHEDULE', 'Chọn ngày chạy phù hợp tần suất và khoảng ngày');
  }
  return { start_date, end_date, frequency: input.frequency, day_of_week: input.dayOfWeek ?? null, day_of_month: input.dayOfMonth ?? null };
}
