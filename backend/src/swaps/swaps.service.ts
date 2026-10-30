import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateSwapDto } from './dto/create-swap.dto';
import { PrismaService } from '../prisma/prisma.service';
import { PostType, SwapStatus } from '@prisma/client';
import {
  PARTICIPANT_SWAP_SELECT,
  participantSwap,
} from '../common/projections/resource.projections';

@Injectable()
/**
 * خدمة المبادلات (Swaps Service)
 *
 * تدير المنطق البرمجي لحفظ المبادلات في الداتابيز والتأكد من الصلاحيات.
 */
export class SwapsService {
  constructor(private prisma: PrismaService) {}

  async create(createSwapDto: CreateSwapDto, currentUserId: string) {
    if (!createSwapDto.postId) {
      throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    }
    const post = await this.prisma.post.findFirst({
      where: {
        id: createSwapDto.postId,
        isAnonymous: false,
        type: PostType.REQUEST,
      },
      select: { id: true, userId: true, title: true },
    });
    if (!post) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');

    const swap = await this.prisma.swapItem.create({
      data: {
        // Helper-authored exchange text is not a contact/identity grant.
        title: post.title,
        startDate: new Date(createSwapDto.startDate),
        dueDate: new Date(createSwapDto.dueDate),
        status: SwapStatus.PENDING,
        postId: post.id,
        borrowerId: post.userId, // The person who requested the item
        lenderId: currentUserId, // The person who is offering to help
      },
      select: PARTICIPANT_SWAP_SELECT,
    });
    return participantSwap(swap, 'helper');
  }

  async findMySwaps(userId: string) {
    const asBorrower = await this.prisma.swapItem.findMany({
      where: {
        borrowerId: userId,
        post: { isAnonymous: false, type: PostType.REQUEST },
      },
      select: PARTICIPANT_SWAP_SELECT,
      orderBy: { createdAt: 'desc' },
    });

    const asLender = await this.prisma.swapItem.findMany({
      where: {
        lenderId: userId,
        post: { isAnonymous: false, type: PostType.REQUEST },
      },
      select: PARTICIPANT_SWAP_SELECT,
      orderBy: { createdAt: 'desc' },
    });

    return {
      asBorrower: asBorrower.map((swap) => participantSwap(swap, 'requester')),
      asLender: asLender.map((swap) => participantSwap(swap, 'helper')),
    };
  }

  // No generic transition, contact grant or bilateral completion fallback.
  updateStatus(): never {
    throw new ForbiddenException('SWAP_STATUS_CHANGE_UNAVAILABLE');
  }
}
