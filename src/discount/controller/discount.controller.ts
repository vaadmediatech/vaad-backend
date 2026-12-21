import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { DiscountService } from '../service/discount.service';
import {
  CreateDiscountDto,
  ListDiscountBoardsQuery,
  ListDiscountsQuery,
  UpdateDiscountDto,
} from '../dto/create-discount.dto';
import {
  ApiAdminAuth,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  discountBoardsExample,
  discountDeletedExample,
  discountExample,
  discountOptionsExample,
  discountPageExample,
  discountStatsExample,
} from '../docs/discount.examples';

const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

@ApiTags('Admin Discounts')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.BOARDS)
@Controller('discounts/admins')
export class DiscountController {
  constructor(private readonly service: DiscountService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a discount',
    description: 'Unknown fields are rejected.',
  })
  @ApiCreated('The new discount', discountExample)
  @ApiBadRequest(
    'endsAt must be in the future',
    'endsAt must be after startsAt',
    'name must not be blank',
    'Percentage discounts cannot exceed 100',
    'Send either appliesToAllBoards or targets, not both.',
    '"Unipole" is not a LED Billboard product. Use mediaAndProductsTypes from /billboards/assets.',
  )
  @ApiConflict('A discount with this name and date range already exists.')
  create(@Token() token: TokenDto, @Body(strictBody) dto: CreateDiscountDto) {
    this.requireAdmin(token);
    return this.service.create(dto);
  }

  /** The Discounts table: ?page, ?limit, ?search, ?status. */
  @Get()
  @ApiOperation({
    summary: 'The Discounts table (paged)',
    description: 'Query: page, limit, search, status.',
  })
  @ApiOk('One page of discounts', discountPageExample)
  @ApiBadRequest()
  list(
    @Token() token: TokenDto,
    @Query(new ValidationPipe({ whitelist: true, transform: true }))
    query: ListDiscountsQuery,
  ) {
    this.requireAdmin(token);
    return this.service.list(query);
  }

  /** Total / Active / Expired cards, each compared to last week. */
  @Get('stats')
  @ApiOperation({
    summary: 'Discounts page cards',
    description:
      'Total, active and expired discounts, each compared to last week.',
  })
  @ApiOk(
    'Each card: count now, count 7 days ago, change in percent',
    discountStatsExample,
  )
  stats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.stats();
  }

  /** Every discount as { _id, name, status }, for the board form dropdown. */
  @Get('options')
  @ApiOperation({
    summary: 'Discounts for the board form dropdown',
    description: 'Every discount as { _id, name, status }.',
  })
  @ApiOk('Every discount', discountOptionsExample)
  options(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.options();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One discount',
    description: '404 if it does not exist.',
  })
  @ApiParam({ name: 'id', description: 'Discount id' })
  @ApiOk('The discount', discountExample)
  @ApiNotFound('Discount not found')
  getOne(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getOne(id);
  }

  /** The boards the discount covers, for the details page table. */
  @Get(':id/boards')
  @ApiOperation({
    summary: 'Boards a discount covers (paged)',
    description: 'For the discount details page table.',
  })
  @ApiParam({ name: 'id', description: 'Discount id' })
  @ApiOk('One page of boards', discountBoardsExample)
  @ApiBadRequest()
  @ApiNotFound('Discount not found')
  boards(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query(new ValidationPipe({ whitelist: true, transform: true }))
    query: ListDiscountBoardsQuery,
  ) {
    this.requireAdmin(token);
    return this.service.listBoards(id, query);
  }

  /** Copies the discount as "<name> 2" (or the next free number). */
  @Post(':id/duplicate')
  @ApiOperation({
    summary: 'Duplicate a discount',
    description: 'Copies it as "<name> 2" (or the next free number).',
  })
  @ApiParam({ name: 'id', description: 'Discount id to copy' })
  @ApiCreated('The copy', {
    ...discountExample,
    _id: '6b17f0943fcafabedd839cb6',
    name: 'October Billboard Campaign 2',
  })
  @ApiNotFound('Discount not found')
  @ApiConflict('Could not find a free name for the copy.')
  duplicate(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.duplicate(id);
  }

  /** Deletes the discount and unlinks it from any board. */
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a discount',
    description: 'Also unlinks it from any board.',
  })
  @ApiParam({ name: 'id', description: 'Discount id' })
  @ApiOk('Deleted', discountDeletedExample)
  @ApiNotFound('Discount not found')
  remove(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.remove(id);
  }

  /** Edits any field; the table's status dropdown sends only `status`. */
  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a discount',
    description:
      "Send only what changed; the table's status dropdown sends only status.",
  })
  @ApiParam({ name: 'id', description: 'Discount id' })
  @ApiOk('The discount after the edit', discountExample)
  @ApiBadRequest(
    'endsAt must be in the future',
    'endsAt must be after startsAt',
    'name must not be blank',
    'Percentage discounts cannot exceed 100',
    'Send either appliesToAllBoards or targets, not both.',
    '"Unipole" is not a LED Billboard product. Use mediaAndProductsTypes from /billboards/assets.',
  )
  @ApiNotFound('Discount not found')
  @ApiConflict('A discount with this name and date range already exists.')
  update(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: UpdateDiscountDto,
  ) {
    this.requireAdmin(token);
    return this.service.update(id, dto);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
