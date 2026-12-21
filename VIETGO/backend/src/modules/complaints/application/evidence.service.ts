import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import type { AuthenticatedUser } from '../../../common/guards/jwt-auth.guard.js';
import { isJpeg, isPdf, isPng } from '../domain/evidence-format.js';
import { ComplaintRepository, evidenceSelect } from '../infrastructure/complaint.repository.js';
import { EvidenceStorage } from '../infrastructure/evidence.storage.js';
import { requireComplaint } from './complaint.service.js';

export const maxEvidenceBytes = 5_000_000;
const maxEvidenceFiles = 5;

export interface EvidenceUpload {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export function validateEvidence(file: EvidenceUpload | undefined) {
  if (!file || file.buffer.length === 0 || file.buffer.length > maxEvidenceBytes) {
    throw new ApiException(400, 'VALIDATION_ERROR', 'Chứng từ phải có dung lượng từ 1 đến 5.000.000 byte');
  }
  const name = file.originalname.normalize('NFKC');
  if (Array.from(name).length > 255 || /[\p{C}<>:"/\\|?*]/u.test(name) || /^[.\s]|\s$/.test(name)) {
    throw new ApiException(400, 'VALIDATION_ERROR', 'Tên chứng từ không hợp lệ');
  }
  const format = /\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase();
  const contents = file.buffer;
  let detected: string | undefined;
  if (format === 'pdf' && isPdf(contents)) detected = 'application/pdf';
  if ((format === 'jpeg' || format === 'jpg') && isJpeg(contents)) detected = 'image/jpeg';
  if (format === 'png' && isPng(contents)) detected = 'image/png';
  if (!detected || detected !== file.mimetype) throw new ApiException(400, 'VALIDATION_ERROR', 'Định dạng chứng từ không hợp lệ');
  return { name, mimeType: detected, contents };
}

@Injectable()
export class EvidenceService {
  private readonly logger = new Logger(EvidenceService.name);

  constructor(
    @Inject(ComplaintRepository) private readonly repository: ComplaintRepository,
    @Inject(EvidenceStorage) private readonly storage: EvidenceStorage,
  ) {}

  async upload(complaintId: bigint, user: AuthenticatedUser, file: EvidenceUpload | undefined, note?: string) {
    const actorId = BigInt(user.id);
    const ownerId = user.role === 'USER' ? actorId : undefined;
    requireComplaint(await this.repository.findById(complaintId, ownerId));
    const { name, mimeType, contents } = validateEvidence(file);
    const storageKey = randomUUID();
    await this.storage.write(storageKey, contents);
    let metadataReadyToCommit = false;

    try {
      return requireComplaint(await this.repository.withLockedTicket(complaintId, ownerId, async (tx, ticket) => {
        // OPEN allows the initial evidence upload. Further USER evidence follows an explicit request.
        if (ownerId === undefined
          ? ticket.assigned_to_user_id !== actorId || !['IN_REVIEW', 'WAITING_CARRIER'].includes(ticket.status) || ticket.forwarding_status === 'PENDING'
          : !['OPEN', 'WAITING_CUSTOMER'].includes(ticket.status)) {
          throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Trạng thái hiện tại không cho phép bổ sung chứng từ');
        }
        const count = await tx.complaintEvidence.count({ where: { complaint_id: complaintId } });
        if (count >= maxEvidenceFiles) throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Ticket đã đạt giới hạn 5 chứng từ');
        const evidence = await tx.complaintEvidence.create({
          data: {
            complaint_id: complaintId, uploaded_by_user_id: actorId, file_name: name, mime_type: mimeType,
            file_size_bytes: BigInt(contents.length), storage_key: storageKey,
            checksum_sha256: createHash('sha256').update(contents).digest('hex'), evidence_note: note,
          },
          select: evidenceSelect,
        });
        await tx.complaintHistory.create({ data: {
          complaint_id: complaintId, actor_user_id: actorId, actor_type: user.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
          event_type: 'EVIDENCE_ADDED', message: note, event_metadata: { evidence_id: evidence.evidence_id.toString() },
        } });
        metadataReadyToCommit = true;
        await tx.complaintTickets.update({ where: { complaint_id: complaintId }, data: { updated_at: new Date() } });
        return evidence;
      }));
    } catch (error) {
      // If the transaction outcome is unclear, keep a file that may already have a committed reference.
      try {
        if (!metadataReadyToCommit) {
          await this.storage.remove(storageKey);
        } else {
          this.logger.warn('Cần đối chiếu tệp chứng từ sau khi kết quả giao dịch chưa xác định');
        }
      } catch {
        this.logger.warn('Chưa xác nhận được việc dọn tệp chứng từ sau giao dịch lỗi');
      }
      throw error;
    }
  }

  async download(complaintId: bigint, evidenceId: bigint, user: AuthenticatedUser) {
    const evidence = await this.repository.findEvidence(complaintId, evidenceId, user.role === 'USER' ? BigInt(user.id) : undefined);
    if (!evidence || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(evidence.storage_key)) {
      throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy chứng từ');
    }
    try {
      const contents = await this.storage.read(evidence.storage_key, evidence.file_size_bytes);
      if (evidence.checksum_sha256 && createHash('sha256').update(contents).digest('hex') !== evidence.checksum_sha256) {
        throw new ApiException(503, 'SERVICE_UNAVAILABLE', 'Chứng từ không khớp checksum đã lưu');
      }
      return { contents, fileName: evidence.file_name };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ApiException(404, 'NOT_FOUND', 'Không tìm thấy chứng từ');
      throw error;
    }
  }
}
