import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Delete,
  UseGuards,
  Request,
  Query,
} from '@nestjs/common';
import {
  PostsService,
  type FindPostQuery,
  type FindPostsQuery,
} from './posts.service';
import { CreatePostDto } from './dto/create-post.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('posts')
/**
 * متحكم الطلبات (Posts Controller)
 *
 * يعالج الطلبات القادمة لإنشاء، جلب، تعديل، أو حذف منشورات.
 * كل المنشورات طلبات (REQUEST)؛ القراءة مصادَق عليها ومشروطة بالجمهور.
 */
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(
    @Body() createPostDto: CreatePostDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.postsService.create(createPostDto, req.user.userId);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(
    @Query() query: FindPostsQuery,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.postsService.findAll(query, req.user.userId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(
    @Param('id') id: string,
    @Query() query: FindPostQuery,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.postsService.findOne(id, query, req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updatePostDto: UpdatePostDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.postsService.update(id, updatePostDto, req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reopen')
  reopen(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.postsService.reopen(id, req.user.userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  remove(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.postsService.remove(id, req.user.userId);
  }
}
