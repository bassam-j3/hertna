import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
  IsIn,
  IsInt,
  Max,
  Min,
  Allow,
} from 'class-validator';
import { AssistanceKind } from '@prisma/client';
import {
  ANONYMOUS_CATEGORY_CODES,
  ANONYMOUS_NEED_CODES,
  ANONYMOUS_QUANTITY_MAX,
  ANONYMOUS_QUANTITY_MIN,
} from '../../common/projections/post.projections';

export class CreatePostDto {
  // Ordinary and free-text anonymous requests require a non-empty title;
  // structured anonymous requests (controlled codes) must omit it. The service enforces the mode-specific contract.
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  category?: string;

  // All posts are REQUEST. OFFER is still present in the legacy enum but is not
  // accepted from callers.
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @IsIn(['REQUEST'])
  type?: 'REQUEST';

  // The help the requester needs (A46); the exchange terms inherit it. Both
  // apps always send it. Older app builds omit it, which stores "not stated".
  @IsOptional()
  @IsIn(Object.values(AssistanceKind))
  assistanceType?: AssistanceKind;

  @IsBoolean()
  @IsOptional()
  urgent?: boolean;

  // Declared only to reject caller-authoritative distance explicitly.
  @IsNumber()
  @IsOptional()
  distanceKm?: number;

  // Declared only to reject arbitrary coordinate injection explicitly.
  @Allow()
  lat?: unknown;

  @Allow()
  lng?: unknown;

  @IsString()
  @IsOptional()
  location?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @IsBoolean()
  @IsOptional()
  isAnonymous?: boolean;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  // Optional enabled canonical destination neighborhood. Never a free-text
  // location and never a personal coordinate.
  @IsString()
  @IsOptional()
  neighborhoodId?: string;

  @IsString()
  @IsOptional()
  @IsIn([...ANONYMOUS_CATEGORY_CODES])
  anonymousCategoryCode?: string;

  @IsString()
  @IsOptional()
  @IsIn([...ANONYMOUS_NEED_CODES])
  anonymousNeedCode?: string;

  @IsInt()
  @Min(ANONYMOUS_QUANTITY_MIN)
  @Max(ANONYMOUS_QUANTITY_MAX)
  @IsOptional()
  anonymousQuantity?: number;
}
