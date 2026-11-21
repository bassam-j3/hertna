import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { InitiativeCategory } from '@prisma/client';

export class CreateInitiativeDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsEnum(InitiativeCategory)
  @IsOptional()
  category?: InitiativeCategory;

  @IsString()
  @IsNotEmpty()
  date: string;

  @IsString()
  @IsNotEmpty()
  time: string;

  @IsString()
  @IsNotEmpty()
  location: string;

  @IsString()
  @IsNotEmpty()
  timeZone: string;

  @IsString()
  @IsNotEmpty()
  scheduledStartAt: string;

  @IsString()
  @IsNotEmpty()
  scheduledEndAt: string;

  @IsNumber()
  @IsOptional()
  maxParticipants?: number;

  @IsString()
  @IsNotEmpty()
  neighborhoodId: string;

  @IsBoolean()
  venuePublicationConsent: boolean;
}
