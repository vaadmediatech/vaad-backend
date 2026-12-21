import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import { CommentService } from './../service/comment.service';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { BlogService } from '../service/blog.service';
import { BlogCategory, BlogTags } from '../enum/blog-category.enum';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  CreateBlogCommentDTO,
  CreateBlogDTO,
  FilterBlogDTO,
} from '../dto/blog.dto';
import {
  ApiAdminOnly,
  ApiAuth,
  ApiBadRequest,
  ApiCreated,
  ApiCreatedExamples,
  ApiOk,
} from '@app/util/swagger/api-docs.decorators';
import {
  blogCommentExample,
  blogCommentWithReplyExample,
  blogExample,
} from '../docs/blog.examples';

const BLOG_ID_PARAM = {
  name: 'id',
  description: 'The blog post id (_id from GET /blogs)',
  example: blogExample._id,
};

@ApiTags('Blogs')
@AdminSection(AdminSectionEnum.BLOG)
@Controller('blogs')
export class BlogController {
  constructor(
    private readonly blogService: BlogService,
    private readonly commentService: CommentService,
  ) {}

  @Get('assets')
  @ApiOperation({
    summary: 'Blog categories and tags (filter and form options)',
    description: 'No login needed.',
  })
  @ApiOk('The values to use in category and tags', {
    tags: Object.values(BlogTags),
    categories: Object.values(BlogCategory),
  })
  assets() {
    return {
      tags: Object.values(BlogTags),
      categories: Object.values(BlogCategory),
    };
  }

  @Post()
  @ApiOperation({
    summary: 'Publish a blog post',
    description:
      'Admin token only. category and tags take values from GET /blogs/assets. image is a full URL. Returns the saved post.',
  })
  @ApiAuth()
  @ApiAdminOnly()
  @ApiCreated('The saved post', { ...blogExample, views: 0 })
  @ApiBadRequest(
    'image must be a URL address',
    'headline should not be empty',
    'category must be one of the following values: Visibility, Location & Visibility, News & Updates, Campaigns',
    'each value in tags must be one of the following values: ...',
  )
  createBlog(@Body() blog: CreateBlogDTO, @Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.blogService.createBlog(blog);
  }

  @Get()
  @ApiOperation({
    summary: 'The blog list',
    description:
      'No login needed. Returns every matching post as a plain array (not paged), most viewed first, then newest. keyword searches the headline, sub-headline and body as whole words. category and tags match any of the values sent: repeat the parameter for each value (category=Campaigns&category=Visibility).',
  })
  @ApiOk('Matching posts', [blogExample])
  @ApiBadRequest(
    'each value in category must be one of the following values: ...',
  )
  getBlogs(@Query() query: FilterBlogDTO) {
    return this.blogService.getBlogs(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One blog post (counts a view)',
    description:
      'No login needed. Each call adds 1 to views. An id that matches no post returns an empty body (null) with 200.',
  })
  @ApiParam(BLOG_ID_PARAM)
  @ApiOk('The post, with views already counted', blogExample)
  getOneBlog(@Param('id') id: string) {
    return this.blogService.getBlogById(id);
  }

  @Post('comments')
  @ApiOperation({
    summary: 'Comment on a post, or reply to a comment',
    description:
      'No login needed. message is required; name and email are optional.\n\n- A comment: send blogId. Returns the saved comment.\n- A reply: send parentCommentId (the comment being answered). Returns that comment with the reply filled in. A comment holds one reply: a new reply replaces the earlier one.',
  })
  @ApiCreatedExamples('The comment, or the parent comment with its reply', {
    comment: { summary: 'A comment on a post', value: blogCommentExample },
    reply: {
      summary: 'A reply: the parent comment with reply',
      value: blogCommentWithReplyExample,
    },
  })
  @ApiBadRequest('message should not be empty', 'email must be an email')
  createComment(@Body() blogDto: CreateBlogCommentDTO) {
    return this.commentService.createComment(blogDto);
  }

  @Get(':id/comments')
  @ApiOperation({
    summary: "A post's comments",
    description:
      'No login needed. Newest first, each with its reply (or no reply field). An id with no comments returns [].',
  })
  @ApiParam(BLOG_ID_PARAM)
  @ApiOk('The comments', [blogCommentWithReplyExample, blogCommentExample])
  getBlogComments(@Param('id') blogId: string) {
    return this.commentService.getComments(blogId);
  }
}
