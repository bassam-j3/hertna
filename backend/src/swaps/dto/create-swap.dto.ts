import { IsString, IsOptional, IsDateString, IsEnum } from 'class-validator';
import { SwapActionType } from '@prisma/client';

export class CreateSwapDto {
  @IsString()
  @IsOptional()
  postId?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  dueDate?: string;

  @IsEnum(SwapActionType)
  @IsOptional()
  actionType?: SwapActionType;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
