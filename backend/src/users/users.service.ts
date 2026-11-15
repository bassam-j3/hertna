import { ForbiddenException, Injectable } from '@nestjs/common';
import { Allow, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { UploadService } from '../upload/upload.service';
import type { StrictUploadedFile } from '../upload/interfaces/uploaded-file.interface';
import {
  OWNER_PROFILE_SELECT,
  ownerProfile,
} from '../common/projections/user.projections';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  city?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  neighborhood?: string;

  @IsOptional()
  @IsString()
  avatar?: string;

  @IsOptional()
  @IsString()
  bio?: string;

  // Preserve this field through ValidationPipe only to explicitly reject it,
  // including null/empty input. There is no generic phone-change capability.
  @Allow()
  phone?: unknown;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadService: UploadService,
  ) {}

  async updateProfile(userId: string, data: UpdateProfileDto) {
    if (data.phone !== undefined) {
      throw new ForbiddenException('PROFILE_PHONE_CHANGE_UNAVAILABLE');
    }
    const { name, city, neighborhood, avatar, bio } = data;
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(typeof name === 'string' && { name }),
        ...(typeof city === 'string' && { city }),
        ...(typeof neighborhood === 'string' && { neighborhood }),
        ...(typeof avatar === 'string' && { avatar }),
        ...(typeof bio === 'string' && { bio }),
      },
      select: OWNER_PROFILE_SELECT,
    });
    return ownerProfile(user);
  }

  async updateAvatar(userId: string, avatarUrl: string) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: avatarUrl },
      select: OWNER_PROFILE_SELECT,
    });
    return ownerProfile(user);
  }

  async uploadAndUpdateAvatar(userId: string, file: StrictUploadedFile) {
    const result = await this.uploadService.uploadFile(
      file,
      'avatars',
      userId,
      'PUBLIC',
      'AVATAR',
      userId,
    );
    const user = await this.updateAvatar(userId, result.url);
    return { avatarUrl: result.url, user };
  }
}
