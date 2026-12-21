import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Prisma, RepeatPlans, ShipmentTemplates } from '../../../generated/prisma/client.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { assertOwnedByUser } from '../../common/utils/ownership.js';
import { PrismaService } from '../../database/prisma.service.js';
import { dbId, PageQuery } from '../../common/pipes/contract-validation.js';
import { addDays, latestDate, nextRunDate, scheduleOf, vietnamToday } from './repeatbox-calendar.js';
import { draftSnapshot, occurrenceView, planView, templateDraft, templateFields, templateView } from './repeatbox-data.js';
import type { DraftDto, PlanDto, TemplateDto } from './repeatbox.dto.js';

type Db = Prisma.TransactionClient;
const notFound = () => new ApiException(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên RepeatBox');
const invalidDraft = () => new ApiException(422, 'INVALID_DRAFT_STATE', 'Kỳ gửi không còn sửa được');

function own<T extends { user_id: bigint }>(row: T | null, user: AuthenticatedUser): T {
  if (!row) throw notFound();
  assertOwnedByUser(user, row.user_id);
  return row;
}
function paging(query: PageQuery) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
async function lockPlan(db: Db, id: bigint) {
  await db.$queryRaw`SELECT repeat_plan_id FROM repeat_plans WHERE repeat_plan_id = ${id} FOR UPDATE`;
  return db.repeatPlans.findUnique({ where: { repeat_plan_id: id }, include: { relation_template_id_user_id: true } });
}

@Injectable()
export class RepeatBoxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RepeatBoxService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.runDuePlans(), 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  private async runDuePlans() {
    if (this.running) return;
    this.running = true;
    try {
      const today = vietnamToday();
      const due = await this.db.repeatPlans.findMany({
        where: { plan_status: 'ACTIVE', next_run_date: { lte: today } },
        orderBy: [{ next_run_date: 'asc' }, { repeat_plan_id: 'asc' }], take: 100, select: { repeat_plan_id: true },
      });
      for (const plan of due) {
        try { await this.generate(plan.repeat_plan_id); }
        catch { this.logger.warn('Chưa tạo được bản nháp cho kế hoạch ' + plan.repeat_plan_id.toString()); }
      }
    } catch { this.logger.warn('Chưa truy vấn được lịch gửi đến hạn'); }
    finally { this.running = false; }
  }

  private generate(id: bigint, user?: AuthenticatedUser) {
    return this.db.$transaction(async tx => {
      const row = await lockPlan(tx, id);
      if (user) own(row, user);
      if (!row || row.plan_status !== 'ACTIVE' || !row.next_run_date) return;
      let nextDate: Date | null = row.next_run_date;
      const today = vietnamToday();
      for (let count = 0; count < 31 && nextDate && nextDate <= today; count++) {
        const key = { repeat_plan_id: id, scheduled_for: nextDate };
        await tx.repeatOccurrences.upsert({
          where: { repeat_plan_id_scheduled_for: key }, update: {},
          create: { ...key, draft_snapshot: templateDraft(row.relation_template_id_user_id) },
        });
        nextDate = nextRunDate(addDays(nextDate, 1), row);
      }
      if (nextDate?.getTime() !== row.next_run_date.getTime()) {
        await tx.repeatPlans.update({ where: { repeat_plan_id: id }, data: {
          next_run_date: nextDate, plan_status: nextDate ? 'ACTIVE' : 'ENDED', updated_at: new Date(),
        } });
      }
    });
  }

  async overview(user: AuthenticatedUser) {
    const today = vietnamToday();
    const owner = BigInt(user.id);
    const duePlans = await this.db.repeatPlans.findMany({ where: { user_id: owner, plan_status: 'ACTIVE', next_run_date: { lte: today } }, select: { repeat_plan_id: true } });
    for (const plan of duePlans) await this.generate(plan.repeat_plan_id, user);
    const [due, upcoming, paused] = await Promise.all([
      this.db.repeatOccurrences.findMany({ where: { relation_repeat_plan_id: { user_id: owner }, occurrence_status: 'DRAFT_READY', scheduled_for: { lte: today } }, include: { relation_repeat_plan_id: true }, orderBy: { scheduled_for: 'asc' } }),
      this.db.repeatPlans.findMany({ where: { user_id: owner, plan_status: 'ACTIVE', next_run_date: { gt: today } }, orderBy: [{ next_run_date: 'asc' }, { repeat_plan_id: 'asc' }] }),
      this.db.repeatPlans.count({ where: { user_id: owner, plan_status: 'PAUSED' } }),
    ]);
    return { due: due.map(row => ({ ...occurrenceView(row), planName: row.relation_repeat_plan_id.plan_name })), upcoming: upcoming.map(planView), today: today.toISOString().slice(0,10), pausedCount: paused };
  }

  async createTemplate(user: AuthenticatedUser, input: TemplateDto) {
    return templateView(await this.db.shipmentTemplates.create({ data: { user_id: BigInt(user.id), ...templateFields(input) } }));
  }

  async templates(user: AuthenticatedUser, query: PageQuery) {
    const { page, pageSize, skip, take } = paging(query);
    const where = { user_id: BigInt(user.id) };
    const [total, rows] = await this.db.$transaction([
      this.db.shipmentTemplates.count({ where }),
      this.db.shipmentTemplates.findMany({ where, skip, take, orderBy: { template_id: 'desc' } }),
    ], { isolationLevel: 'RepeatableRead' });
    return { items: rows.map(templateView), page, pageSize, total };
  }

  private async ownedTemplate(db: Db, user: AuthenticatedUser, id: bigint): Promise<ShipmentTemplates> {
    return own(await db.shipmentTemplates.findUnique({ where: { template_id: id } }), user);
  }

  async template(user: AuthenticatedUser, id: bigint) { return templateView(await this.ownedTemplate(this.db, user, id)); }

  async updateTemplate(user: AuthenticatedUser, id: bigint, input: TemplateDto) {
    await this.ownedTemplate(this.db, user, id);
    return templateView(await this.db.shipmentTemplates.update({
      where: { template_id: id }, data: { ...templateFields(input), updated_at: new Date() },
    }));
  }

  async createPlan(user: AuthenticatedUser, input: PlanDto) {
    const template = await this.ownedTemplate(this.db, user, dbId(input.templateId, 'templateId'));
    const schedule = scheduleOf(input);
    const next = nextRunDate(latestDate(schedule.start_date, vietnamToday()), schedule);
    if (!next || !template.is_active) throw new ApiException(422, 'INVALID_PLAN_SCHEDULE', 'Kế hoạch không có kỳ gửi còn hiệu lực');
    const row = await this.db.repeatPlans.create({ data: {
      ...schedule, user_id: BigInt(user.id), plan_name: input.name, template_id: template.template_id, next_run_date: next,
    } });
    return planView(row);
  }

  async plans(user: AuthenticatedUser, query: PageQuery) {
    const { page, pageSize, skip, take } = paging(query);
    const where = { user_id: BigInt(user.id) };
    const [total, rows] = await this.db.$transaction([
      this.db.repeatPlans.count({ where }),
      this.db.repeatPlans.findMany({ where, skip, take, orderBy: { repeat_plan_id: 'desc' } }),
    ], { isolationLevel: 'RepeatableRead' });
    return { items: rows.map(planView), page, pageSize, total };
  }

  async plan(user: AuthenticatedUser, id: bigint) {
    return planView(own(await this.db.repeatPlans.findUnique({ where: { repeat_plan_id: id } }), user));
  }

  updatePlan(user: AuthenticatedUser, id: bigint, input: PlanDto) {
    return this.db.$transaction(async tx => {
      const row = own(await lockPlan(tx, id), user);
      const template = await this.ownedTemplate(tx, user, dbId(input.templateId, 'templateId'));
      const schedule = scheduleOf(input);
      const next = nextRunDate(latestDate(schedule.start_date, addDays(vietnamToday(), 1)), schedule);
      if (!next || !template.is_active) throw new ApiException(422, 'INVALID_PLAN_SCHEDULE', 'Kế hoạch không có kỳ tương lai còn hiệu lực');
      const status = row.plan_status === 'ENDED' ? 'PAUSED' : row.plan_status;
      return planView(await tx.repeatPlans.update({ where: { repeat_plan_id: id }, data: {
        ...schedule, plan_name: input.name, template_id: template.template_id, plan_status: status, next_run_date: next, updated_at: new Date(),
      } }));
    });
  }

  changeStatus(user: AuthenticatedUser, id: bigint, status: 'PAUSED' | 'ACTIVE') {
    return this.db.$transaction(async tx => {
      const row: RepeatPlans = own(await lockPlan(tx, id), user);
      if (row.plan_status === status) return planView(row);
      const next = status === 'ACTIVE' ? nextRunDate(latestDate(row.start_date, vietnamToday()), row) : row.next_run_date;
      if (row.plan_status === 'ENDED' || (status === 'ACTIVE' && !next)) {
        throw new ApiException(422, 'INVALID_PLAN_STATUS', 'Kế hoạch đã hết hiệu lực');
      }
      return planView(await tx.repeatPlans.update({ where: { repeat_plan_id: id }, data: {
        plan_status: status, next_run_date: next, updated_at: new Date(),
      } }));
    });
  }

  async occurrences(user: AuthenticatedUser, planId: bigint, query: PageQuery) {
    await this.generate(planId, user);
    const { page, pageSize, skip, take } = paging(query);
    const where = { repeat_plan_id: planId };
    const [total, rows] = await this.db.$transaction([
      this.db.repeatOccurrences.count({ where }),
      this.db.repeatOccurrences.findMany({ where, skip, take, orderBy: { scheduled_for: 'desc' } }),
    ], { isolationLevel: 'RepeatableRead' });
    return { items: rows.map(occurrenceView), page, pageSize, total };
  }

  private async ownedOccurrence(db: Db, user: AuthenticatedUser, id: bigint) {
    const row = await db.repeatOccurrences.findUnique({ where: { occurrence_id: id }, include: { relation_repeat_plan_id: true } });
    if (!row) throw notFound();
    assertOwnedByUser(user, row.relation_repeat_plan_id.user_id);
    return row;
  }

  async occurrence(user: AuthenticatedUser, id: bigint) { return occurrenceView(await this.ownedOccurrence(this.db, user, id)); }

  mutateDraft(user: AuthenticatedUser, id: bigint, input?: DraftDto) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT occurrence_id FROM repeat_occurrences WHERE occurrence_id = ${id} FOR UPDATE`;
      const row = await this.ownedOccurrence(tx, user, id);
      if (!input && row.occurrence_status === 'SKIPPED') return occurrenceView(row);
      if (row.occurrence_status !== 'DRAFT_READY' || row.shipment_id !== null) throw invalidDraft();
      if (row.rate_request_id) {
        const booking = await tx.shipments.findFirst({
          where: { booking_status: { in: ['PENDING', 'UNKNOWN', 'SUCCESS'] },
            relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { rate_request_id: row.rate_request_id } } },
          select: { shipment_id: true },
        });
        if (booking) throw invalidDraft();
        await tx.rates.updateMany({
          where: { relation_quote_attempt_id_carrier_id: { rate_request_id: row.rate_request_id } }, data: { is_available: false },
        });
      }
      return occurrenceView(await tx.repeatOccurrences.update({ where: { occurrence_id: id }, data: {
        ...(input ? { draft_snapshot: draftSnapshot(input), rate_request_id: null } : { occurrence_status: 'SKIPPED' }),
        updated_at: new Date(),
      } }));
    });
  }
}
