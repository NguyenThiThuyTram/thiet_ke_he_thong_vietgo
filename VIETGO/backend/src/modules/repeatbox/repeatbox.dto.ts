import { Type } from 'class-transformer';
import { IsDefined, IsIn, IsInt, IsObject, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { OptionalField, TrimText } from '../../common/pipes/contract-validation.js';
import { ParcelDto } from '../quotes/quote-input.dto.js';

class TemplateContactDto {
  @IsString() @Matches(/\S/u) @MaxLength(100) name!: string;
  @IsString() @Matches(/\S/u) @MaxLength(20) phone!: string;
  @IsString() @Matches(/\S/u) address!: string;
  @OptionalField() @IsString() @MaxLength(40) provinceCode?: string;
  @OptionalField() @IsString() @MaxLength(40) wardCode?: string;
}

export class DraftDto {
  @IsDefined() @IsObject() @ValidateNested() @Type(() => TemplateContactDto) sender!: TemplateContactDto;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => TemplateContactDto) receiver!: TemplateContactDto;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => ParcelDto) parcel!: ParcelDto;
  @IsIn(['SHOP', 'RECEIVER']) payer!: 'SHOP' | 'RECEIVER';
  @Matches(/^[0-9]+$/) codAmount!: string;
}

export class TemplateDto extends DraftDto {
  @TrimText() @IsString() @Length(1, 150) name!: string;
}

const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
export class PlanDto {
  @Matches(/^-?\d+$/) templateId!: string;
  @TrimText() @IsString() @Length(1, 150) name!: string;
  @IsIn(['WEEKLY', 'MONTHLY']) frequency!: 'WEEKLY' | 'MONTHLY';
  @OptionalField() @IsInt() @Min(1) @Max(7) dayOfWeek?: number;
  @OptionalField() @IsInt() @Min(1) @Max(31) dayOfMonth?: number;
  @Matches(dateOnly) startDate!: string;
  @OptionalField() @Matches(dateOnly) endDate?: string;
}

export class PlanStatusDto {
  @IsIn(['ACTIVE', 'PAUSED']) status!: 'ACTIVE' | 'PAUSED';
}
