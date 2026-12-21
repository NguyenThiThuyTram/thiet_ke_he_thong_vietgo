import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { ComplaintService } from '../application/complaint.service.js';
import { AdminActionDto, AdminComplaintQuery, CarrierUpdateDto, ManualForwardDto } from './complaint.dto.js';
import { complaintDetailDto, complaintDto, historyDto } from './complaint.mapper.js';
import { ContractPipe, dbId, invalid } from '../../../common/pipes/contract-validation.js';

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
  @Reflect.metadata('design:paramtypes', [Object, String, AdminActionDto])
  async act(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(AdminActionDto)) body: AdminActionDto) {
    return complaintDetailDto(await this.complaints.act(dbId(id, 'complaintId'), BigInt(user.id), {
      action: body.action, startReview: body.startReview, message: body.message, completed: body.completed,
      resolutionId: body.resolutionId === undefined ? undefined : dbId(body.resolutionId, 'resolutionId'),
      assignedToUserId: body.assignedToUserId === undefined ? undefined : dbId(body.assignedToUserId, 'assignedToUserId'),
    }));
  }

  @Post(':complaintId/forward')
  @HttpCode(200)
  @Reflect.metadata('design:paramtypes', [Object, String, Object])
  async forward(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Res({ passthrough: true }) response: Response) {
    const detail = await this.complaints.forward(dbId(id, 'complaintId'), BigInt(user.id));
    if (detail.forwarding_status === 'UNKNOWN') response.status(202);
    return complaintDto(detail);
  }

  @Post(':complaintId/manual-forward')
  @HttpCode(200)
  @Reflect.metadata('design:paramtypes', [Object, String, ManualForwardDto])
  async recordManualForward(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(ManualForwardDto)) body: ManualForwardDto) {
    const contactedAt = new Date(body.contactedAt);
    if (!Number.isFinite(contactedAt.getTime()) || contactedAt > new Date()) {
      throw invalid('contactedAt', 'Thời điểm liên hệ phải hợp lệ và không nằm trong tương lai');
    }
    return complaintDetailDto(await this.complaints.recordManualForward(dbId(id, 'complaintId'), BigInt(user.id), { ...body, contactedAt }));
  }

  @Post(':complaintId/carrier-updates')
  @Reflect.metadata('design:paramtypes', [Object, String, CarrierUpdateDto])
  async recordCarrierUpdate(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(CarrierUpdateDto)) body: CarrierUpdateDto) {
    const occurredAt = new Date(body.occurredAt);
    if (!Number.isFinite(occurredAt.getTime())) throw invalid('occurredAt', 'Thời điểm không hợp lệ');
    return historyDto(await this.complaints.recordCarrierUpdate(dbId(id, 'complaintId'), BigInt(user.id), { ...body, occurredAt }));
  }
}
