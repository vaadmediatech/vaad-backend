import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

class Paging {
  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}

/** A customer's own watch list. */
export class MyWatchesDto extends Paging {}

/** The Watch Boards table: Search and the Billboard / Location / Date filters. */
export class WatchListDto extends Paging {
  @ApiPropertyOptional({
    example: 'john',
    description:
      "Customer name or email, or a watched board's name or location",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description:
      'Billboard filter: a board id from GET /watch-boards/admins/filters',
    example: '6b17e224c627eefe2f48d638',
  })
  @IsOptional()
  @IsMongoId()
  billboardId?: string;

  @ApiPropertyOptional({
    example: 'Lagos',
    description:
      'Location filter: state (from GET /watch-boards/admins/filters)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  state?: string;

  @ApiPropertyOptional({
    example: 'Lekki',
    description: 'Location filter: city, with state',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  city?: string;

  @ApiPropertyOptional({
    example: '2026-02-01',
    description: 'Date filter: watched on or after this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-02-28',
    description: 'Date filter: watched on or before this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

/** The details page's boards table (7 a page in the design). */
export class WatchedBoardsDto {
  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 7;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}
