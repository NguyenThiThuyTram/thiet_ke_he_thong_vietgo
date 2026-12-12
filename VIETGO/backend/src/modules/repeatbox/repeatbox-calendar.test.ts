import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateLabel, nextRunDate, scheduleOf } from './repeatbox-calendar.js';

const asDate = (date: string) => new Date(date + 'T00:00:00.000Z');

test('monthly plans clamp to the last day and return to the requested day the next month', () => {
  const schedule = { frequency: 'MONTHLY', day_of_week: null, day_of_month: 31, end_date: null };
  assert.equal(dateLabel(nextRunDate(asDate('2028-02-01'), schedule)), '2028-02-29');
  assert.equal(dateLabel(nextRunDate(asDate('2028-03-01'), schedule)), '2028-03-31');
  assert.equal(dateLabel(nextRunDate(asDate('2027-02-01'), schedule)), '2027-02-28');
});

test('weekly plans respect the end date and reject mismatched or impossible calendar input', () => {
  const schedule = { frequency: 'WEEKLY', day_of_week: 1, day_of_month: null, end_date: asDate('2026-12-14') };
  assert.equal(dateLabel(nextRunDate(asDate('2026-12-12'), schedule)), '2026-12-14');
  assert.equal(nextRunDate(asDate('2026-12-15'), schedule), null);
  assert.throws(() => scheduleOf({ templateId: '1', name: 'Demo', frequency: 'WEEKLY', dayOfWeek: 1, startDate: '2026-02-31' }));
  assert.throws(() => scheduleOf({ templateId: '1', name: 'Demo', frequency: 'WEEKLY', dayOfMonth: 1, startDate: '2026-12-12' }));
});
