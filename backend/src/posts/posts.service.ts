import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { CreatePostDto } from './dto/create-post.dto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, PostType } from '@prisma/client';
import { POST_BROWSE_SELECT } from '../common/projections/resource.projections';

export interface FindPostsQuery {
  type?: PostType;
  category?: string;
  search?: string;
  lat?: unknown;
  lng?: unknown;
}

@Injectable()
/**
 * خدمة الطلبات (Posts Service)
 *
 * تتعامل مباشرة مع قاعدة البيانات Prisma وتنفذ المنطق البرمجي (Business Logic)
 * لحفظ، استرجاع، وحذف الطلبات.
 */
export class PostsService {
  constructor(private prisma: PrismaService) {}

  async create(createPostDto: CreatePostDto, userId: string) {
    // No free-text/photo anonymous publication until controlled templates exist.
    if (createPostDto.isAnonymous) {
      throw new ForbiddenException('POST_ANONYMOUS_UNAVAILABLE');
    }
    if (createPostDto.distanceKm !== undefined) {
      throw new BadRequestException('POST_DISTANCE_UNAVAILABLE');
    }
    // Demand-driven paradigm: all posts are strictly REQUEST.
    return this.prisma.post.create({
      data: {
        title: createPostDto.title,
        category: createPostDto.category,
        urgent: createPostDto.urgent,
        image: createPostDto.image,
        tags: createPostDto.tags,
        type: PostType.REQUEST,
        description: createPostDto.description || '',
        location: createPostDto.location || '',
        isAnonymous: false,
        userId,
      },
      select: POST_BROWSE_SELECT,
    });
  }

  // Canonical centroid/distance work is deferred. Never query private personal
  // coordinates or evaluate attacker-selected origins in this legacy endpoint.
  async findAll(query: FindPostsQuery) {
    if (query.lat !== undefined || query.lng !== undefined) {
      throw new BadRequestException('POST_ORIGIN_UNAVAILABLE');
    }
    if (query.type && query.type !== PostType.REQUEST) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }
    const where: Prisma.PostWhereInput = {
      isAnonymous: false,
      type: PostType.REQUEST,
    };
    if (query.category) {
      where.category = query.category;
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return this.prisma.post.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: POST_BROWSE_SELECT,
    });
  }

  async findOne(id: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, isAnonymous: false, type: PostType.REQUEST },
      select: POST_BROWSE_SELECT,
    });

    if (!post) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }

    return post;
  }

  async remove(id: string, userId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });

    if (!post) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }

    if (post.userId !== userId) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }

    return this.prisma.post.delete({
      where: { id },
      select: { id: true },
    });
  }
}
