import { Module } from '@nestjs/common';
import { ComplaintService } from './application/complaint.service.js';
import { EvidenceService } from './application/evidence.service.js';
import { ComplaintRepository } from './infrastructure/complaint.repository.js';
import { EvidenceStorage } from './infrastructure/evidence.storage.js';
import { AdminComplaintController } from './presentation/admin-complaint.controller.js';
import { ComplaintController } from './presentation/complaint.controller.js';

@Module({
  controllers: [ComplaintController, AdminComplaintController],
  providers: [ComplaintService, EvidenceService, ComplaintRepository, EvidenceStorage],
})
export class ComplaintsModule {}
