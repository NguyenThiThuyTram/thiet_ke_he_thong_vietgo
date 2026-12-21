import { IsISO8601, IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { AdminComplaintAction, ComplaintCategory, ComplaintStatus } from '../domain/complaint.types.js';
import { OptionalField, PageQuery, TrimText } from '../../../common/pipes/contract-validation.js';

export class CreateComplaintDto {
  @IsString() @Matches(/^-?\d+$/)
  shipmentId!: string;

  @IsIn(['DELAYED', 'LOST', 'DAMAGED', 'OTHER'] satisfies ComplaintCategory[])
  category!: ComplaintCategory;

  @OptionalField() @TrimText() @IsString() @MaxLength(200)
  subject?: string;

  @TrimText() @IsString() @MinLength(1)
  description!: string;
}

export class AdminComplaintQuery extends PageQuery {
  @OptionalField() @TrimText() @IsString() @MinLength(1) @MaxLength(200)
  q?: string;

  @OptionalField() @IsIn(['OPEN', 'IN_REVIEW', 'WAITING_CUSTOMER', 'WAITING_CARRIER', 'RESOLVED', 'REJECTED', 'CLOSED'] satisfies ComplaintStatus[])
  status?: ComplaintStatus;
}

export class CustomerUpdateDto {
  @TrimText() @IsString() @MinLength(1)
  message!: string;
}

export class EvidenceDto {
  @OptionalField() @TrimText() @IsString()
  note?: string;
}

export class ResolutionDecisionDto {
  @IsString() @Matches(/^-?\d+$/)
  resolutionId!: string;

  @IsIn(['CONFIRM', 'REOPEN'])
  decision!: 'CONFIRM' | 'REOPEN';

  @OptionalField() @TrimText() @IsString() @MinLength(1)
  reason?: string;
}

export class AdminActionDto {
  @OptionalField() @IsIn([true])
  completed?: boolean;

  @OptionalField() @IsString() @Matches(/^-?\d+$/)
  resolutionId?: string;

  @IsIn(['ASSIGN', 'START_REVIEW', 'REQUEST_INFORMATION', 'MARK_RESOLVED', 'MARK_REJECTED', 'CLOSE'] satisfies AdminComplaintAction[])
  action!: AdminComplaintAction;

  @OptionalField() @IsIn([true, false])
  startReview?: boolean;

  @OptionalField() @IsString() @Matches(/^-?\d+$/)
  assignedToUserId?: string;

  @OptionalField() @TrimText() @IsString()
  message?: string;
}

export class CarrierUpdateDto extends CustomerUpdateDto {
  @IsIn([true, false])
  sufficient!: boolean;

  @TrimText() @IsString() @MinLength(1)
  source!: string;

  @OptionalField() @TrimText() @IsString()
  reference?: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/)
  occurredAt!: string;
}

export class ManualForwardDto extends CustomerUpdateDto {
  @IsIn(['SENT', 'FAILED', 'UNKNOWN'])
  outcome!: 'SENT' | 'FAILED' | 'UNKNOWN';

  @OptionalField() @IsIn([true, false])
  verification?: boolean;

  @TrimText() @IsString() @MinLength(1)
  channel!: string;

  @OptionalField() @TrimText() @IsString()
  reference?: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/)
  contactedAt!: string;
}
