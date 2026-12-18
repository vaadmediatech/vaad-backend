import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';
import { BlogCategory, BlogTags } from '../enum/blog-category.enum';

export class CreateBlogDTO {
  @ApiProperty({
    example: 'https://images.vaad.example/blog/lagos-billboards.jpg',
    description: 'The cover image, as a full URL',
  })
  @IsUrl()
  @IsNotEmpty()
  image: string;

  @ApiProperty({ example: 'Where to advertise in Lagos this season' })
  @IsString()
  @IsNotEmpty()
  headline: string;

  @ApiProperty({
    example: 'The junctions with the most traffic, and what they cost',
  })
  @IsString()
  @IsNotEmpty()
  subHeadline: string;

  @ApiProperty({ enum: BlogCategory, example: BlogCategory.Campaigns })
  @IsEnum(BlogCategory)
  @IsNotEmpty()
  category: BlogCategory;

  @ApiPropertyOptional({
    enum: BlogTags,
    isArray: true,
    example: [BlogTags.Campaigns, BlogTags.NewsAndUpdate],
  })
  @IsEnum(BlogTags, { each: true })
  @IsOptional()
  tags: BlogTags[];

  @ApiProperty({ example: 'Lagos traffic is changing...' })
  @IsString()
  @IsNotEmpty()
  body: string;
}

export class FilterBlogDTO {
  @ApiPropertyOptional({
    example: 'Lagos',
    description: 'Whole words in the headline, sub-headline or body',
  })
  @IsOptional()
  keyword: string;

  @ApiPropertyOptional({
    enum: BlogCategory,
    isArray: true,
    description: 'Repeat for several: category=Campaigns&category=Visibility',
  })
  @IsEnum(BlogCategory, { each: true })
  @IsOptional()
  category: BlogCategory[];

  @ApiPropertyOptional({
    enum: BlogTags,
    isArray: true,
    description: 'Repeat for several: tags=Campaigns&tags=Security',
  })
  @IsEnum(BlogTags, { each: true })
  @IsOptional()
  tags: BlogTags[];
}

export class CreateBlogCommentDTO {
  @ApiPropertyOptional({ example: 'Ada Obi' })
  @IsString()
  @IsOptional()
  name: string;

  @ApiPropertyOptional({ example: 'ada@example.com' })
  @IsEmail()
  @IsOptional()
  email: string;

  @ApiPropertyOptional({
    example: '6b2a1f0c9e1d4a3b2c1d0e9f',
    description: 'The post being commented on (for a comment)',
  })
  @IsString()
  @IsOptional()
  blogId: string;

  @ApiPropertyOptional({
    example: '6b2a20aa9e1d4a3b2c1d0f10',
    description: 'The comment being answered (for a reply)',
  })
  @IsString()
  @IsOptional()
  parentCommentId: string;

  @ApiProperty({ example: 'Very useful, thanks.' })
  @IsString()
  @IsNotEmpty()
  message: string;
}
