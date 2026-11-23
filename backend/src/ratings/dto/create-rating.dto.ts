import {
  Allow,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * A rating is one integer 1-5 of the derived counterpart on one verified
 * completed exchange. `swapId` is validated in the service so that a legacy
 * association request can be refused as unavailable rather than as a schema
 * error, and so the message never echoes caller input.
 */
export class CreateRatingDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  swapId?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  // Legacy-only association fields. Declared so whitelisting keeps them, then
  // refused explicitly: a caller can never choose the author or the target.
  @IsOptional()
  @Allow()
  swapItemId?: unknown;

  @IsOptional()
  @Allow()
  targetUserId?: unknown;

  @IsOptional()
  @Allow()
  authorId?: unknown;
}
