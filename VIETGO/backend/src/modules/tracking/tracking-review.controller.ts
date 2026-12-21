import { Controller, Get, Inject, Param, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ContractPipe, dbId, PageQuery } from '../../common/pipes/contract-validation.js';
import { ApiException } from '../../common/filters/api-exception.filter.js';
import { PrismaService } from '../../database/prisma.service.js';

@Roles('ADMIN')
@Controller('admin/tracking/reviews')
export class TrackingReviewController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Get()
  async list(@Query(new ContractPipe(PageQuery)) query: PageQuery) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = { review_reason: { not: null }, reviewed_at: null };
    const [total, rows] = await this.db.$transaction([
      this.db.trackingEvents.count({ where }),
      this.db.trackingEvents.findMany({ where, orderBy: [{ received_at: 'desc' }, { tracking_event_id: 'desc' }],
        skip: (page - 1) * pageSize, take: pageSize, select: {
          tracking_event_id: true, shipment_id: true, carrier_status: true, normalized_status: true,
          review_reason: true, event_time: true, received_at: true,
        } }),
    ]);
    return { items: rows.map(row => ({ ...row, tracking_event_id: String(row.tracking_event_id),
      shipment_id: String(row.shipment_id) })), total, page, pageSize };
  }

  @Patch(':eventId')
  async review(@CurrentUser() user: AuthenticatedUser, @Param('eventId') eventId: string) {
    const id = dbId(eventId, 'eventId');
    const result = await this.db.trackingEvents.updateMany({
      where: { tracking_event_id: id, review_reason: { not: null }, reviewed_at: null },
      data: { reviewed_at: new Date(), reviewed_by: user.id },
    });
    if (!result.count) throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy sự kiện cần xác minh');
    return { eventId: String(id), reviewed: true };
  }
}
