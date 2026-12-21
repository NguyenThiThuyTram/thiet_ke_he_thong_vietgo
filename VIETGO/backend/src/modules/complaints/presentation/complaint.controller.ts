import {
  Body, Controller, Get, Headers, Inject, Param, PayloadTooLargeException, Post, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { ComplaintService } from '../application/complaint.service.js';
import { EvidenceService, maxEvidenceBytes, type EvidenceUpload } from '../application/evidence.service.js';
import { AdminComplaintQuery, CreateComplaintDto, CustomerUpdateDto, EvidenceDto, ResolutionDecisionDto } from './complaint.dto.js';
import { complaintDetailDto, complaintDto, evidenceDto, historyDto } from './complaint.mapper.js';
import { ContractPipe, dbId, invalid } from '../../../common/pipes/contract-validation.js';

const EvidenceMultipart = FileInterceptor('file', { limits: { fileSize: maxEvidenceBytes + 1, files: 1, fields: 1 } });
const evidenceMultipart = new EvidenceMultipart();

@Controller('complaints')
export class ComplaintController {
  constructor(
    @Inject(ComplaintService) private readonly complaints: ComplaintService,
    @Inject(EvidenceService) private readonly evidence: EvidenceService,
  ) {}

  @Post()
  @Roles('USER')
  @Reflect.metadata('design:paramtypes', [Object, String, CreateComplaintDto, Object])
  async create(@CurrentUser() user: AuthenticatedUser, @Headers('idempotency-key') key: string | undefined,
    @Body(new ContractPipe(CreateComplaintDto)) body: CreateComplaintDto, @Res({ passthrough: true }) response: Response) {
    if (typeof key !== 'string' || !key.trim() || key.length > 100) throw invalid('Idempotency-Key', 'Khóa phải dài từ 1 đến 100 ký tự');
    const result = await this.complaints.create(user, key, { ...body, shipmentId: dbId(body.shipmentId, 'shipmentId') });
    response.status(result.created ? 201 : 200);
    return complaintDto(result.ticket);
  }

  @Get()
  @Roles('USER')
  async list(@CurrentUser() user: AuthenticatedUser, @Query(new ContractPipe(AdminComplaintQuery)) page: AdminComplaintQuery) {
    const result = await this.complaints.listForUser(BigInt(user.id), page);
    return { ...result, items: result.items.map(complaintDto) };
  }

  @Get(':complaintId')
  @Roles('USER', 'ADMIN')
  @Reflect.metadata('design:paramtypes', [Object, String])
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string) {
    const detail = await this.complaints.detail(dbId(id, 'complaintId'), user);
    const dto = complaintDetailDto(detail, user.role === 'ADMIN');
    return user.role === 'ADMIN' ? { ...dto, apiForwarding: this.complaints.apiForwarding(detail) } : dto;
  }

  @Post(':complaintId/resolution-decisions')
  @Roles('USER')
  @Reflect.metadata('design:paramtypes', [Object, String, ResolutionDecisionDto])
  async decide(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(ResolutionDecisionDto)) body: ResolutionDecisionDto) {
    const result = await this.complaints.decideResolution(dbId(id, 'complaintId'), BigInt(user.id),
      dbId(body.resolutionId, 'resolutionId'), body.decision, body.reason);
    return complaintDetailDto(result, false);
  }

  @Post(':complaintId/updates')
  @Roles('USER')
  @Reflect.metadata('design:paramtypes', [Object, String, CustomerUpdateDto])
  async update(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Body(new ContractPipe(CustomerUpdateDto)) body: CustomerUpdateDto) {
    return historyDto(await this.complaints.addCustomerUpdate(dbId(id, 'complaintId'), BigInt(user.id), body.message));
  }

  @Post(':complaintId/evidence')
  @Roles('USER', 'ADMIN')
  @UseInterceptors({
    async intercept(context: ExecutionContext, next: CallHandler) {
      try {
        return await evidenceMultipart.intercept(context, next);
      } catch (error) {
        if (error instanceof PayloadTooLargeException) throw invalid('file', 'Dung lượng tối đa là 5.000.000 byte');
        throw error;
      }
    },
  })
  @Reflect.metadata('design:paramtypes', [Object, String, Object, EvidenceDto])
  async upload(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @UploadedFile() file: EvidenceUpload | undefined, @Body(new ContractPipe(EvidenceDto)) body: EvidenceDto) {
    return evidenceDto(await this.evidence.upload(dbId(id, 'complaintId'), user, file, body.note));
  }

  @Get(':complaintId/evidence/:evidenceId')
  @Roles('USER', 'ADMIN')
  @Reflect.metadata('design:paramtypes', [Object, String, String, Object])
  async download(@CurrentUser() user: AuthenticatedUser, @Param('complaintId') id: string,
    @Param('evidenceId') evidenceId: string, @Res() response: Response) {
    const file = await this.evidence.download(dbId(id, 'complaintId'), dbId(evidenceId, 'evidenceId'), user);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.attachment(file.fileName).type('application/octet-stream').send(file.contents);
  }
}
