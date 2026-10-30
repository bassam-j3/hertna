import {
  IsString,
  IsNotEmpty,
  IsDateString,
  IsOptional,
  IsEnum,
} from 'class-validator';
import { SwapActionType } from '@prisma/client';

export class CreateSwapDto {
  @IsString()
  @IsOptional()
  postId?: string;

  // Exchange title is derived from the linked visible request, never helper text.

  @IsDateString()
  @IsNotEmpty()
  startDate: string;

  @IsDateString()
  @IsNotEmpty()
  dueDate: string;

  @IsEnum(SwapActionType)
  @IsOptional()
  actionType?: SwapActionType;
}
