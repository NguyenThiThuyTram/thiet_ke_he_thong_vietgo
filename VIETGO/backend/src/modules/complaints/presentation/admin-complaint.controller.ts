import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { ComplaintService } from '../application/complaint.service.js';
import { AdminActionDto, AdminComplaintQuery, CarrierUpdateDto } from './complaint.dto.js';
import { complaintDetailDto, complaintDto, historyDto } from './complaint.mapper.js';
import { ContractPipe, dbId, invalid } from './contract-validation.js';

@Controller('admin/complaints')
@Roles('ADMIN')
export class AdminComplaintController {
  constructor(@Inject(ComplaintService) private readonly complaints: ComplaintService) {}

  @Get()
  async list(@Query(new ContractPipe(AdminComplaintQuery)) query: AdminComplaintQuery) {
    const result = await this.complaints.listForAdmin(query);
    return { ...result, items: result.items.map(complaintDto) };
  }

  @Post(':complaintId/actions')
  @HttpCode(200)
  async act(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(AdminActionDto)) body: AdminActionDto) {
    return complaintDetailDto(await this.complaints.act(dbId(id, 'complaintId'), BigInt(user.id), {
      action: body.action, message: body.message,
      assignedToUserId: body.assignedToUserId === undefined ? undefined : dbId(body.assignedToUserId, 'assignedToUserId'),
    }));
  }

  @Post(':complaintId/carrier-updates')
  async recordCarrierUpdate(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(CarrierUpdateDto)) body: CarrierUpdateDto) {
    const occurredAt = new Date(body.occurredAt);
    if (!Number.isFinite(occurredAt.getTime())) throw invalid('occurredAt', 'Thời điểm không hợp lệ');
    return historyDto(await this.complaints.recordCarrierUpdate(dbId(id, 'complaintId'), BigInt(user.id), { ...body, occurredAt }));
  }
}
