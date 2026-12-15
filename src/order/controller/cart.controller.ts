import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { OrderItemDTO, UpdateCartItemDTO } from '../dto/order.dto';
import { CartService } from '../service/cart.service';
import {
  ApiAuth,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
} from '@app/util/swagger/api-docs.decorators';
import { cartExample, cartItemExample } from '../docs/order.examples';

@ApiTags('Carts')
@ApiAuth()
@Controller('carts')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  /** My Cart panel: { carts, count, subtotal }. */
  @Get()
  @ApiOperation({
    summary: 'My Cart panel',
    description:
      "The signed-in customer's cart, newest first. Returns { carts, count, subtotal }. Each item has the board (photos signed), bookable, unavailableReason and amount = current price x months. subtotal counts bookable items only.",
  })
  @ApiOk('The cart', cartExample)
  getCart(@Token() { identifier }: TokenDto) {
    return this.cartService.getUserCart(identifier);
  }

  @Post()
  @ApiOperation({
    summary: 'Add a board to the cart',
    description:
      '400 if the board is not approved or not available yet, the start date is in the past, or the board is already in the cart. 404 if the board does not exist. Returns the added item.',
  })
  @ApiCreated('The added item, shown like a GET /carts item', cartItemExample)
  @ApiBadRequest(
    'This board is not available yet',
    'This board is not open for booking',
    'Start date cannot be in the past',
    'Start date is not a valid date',
    'Billboard already added to cart',
  )
  @ApiNotFound('Billboard not found')
  addToCart(@Body() item: OrderItemDTO, @Token() { identifier }: TokenDto) {
    return this.cartService.addToCart(identifier, item);
  }

  @Patch('/:id')
  @ApiOperation({
    summary: "Change a cart item's months or start date",
    description: 'Send only what changed. 400 for a past start date.',
  })
  @ApiParam({ name: 'id', description: 'Cart item id (carts[]._id)' })
  @ApiOk('The changed item', cartItemExample)
  @ApiBadRequest(
    'Start date cannot be in the past',
    'Start date is not a valid date',
  )
  @ApiNotFound('Cart item not found')
  updateCart(
    @Param('id') id: string,
    @Body() changes: UpdateCartItemDTO,
    @Token() { identifier }: TokenDto,
  ) {
    return this.cartService.updateCart(id, identifier, changes);
  }

  @Delete('/:id')
  @ApiOperation({
    summary: 'Remove an item from the cart',
    description: 'Returns { success: true }.',
  })
  @ApiParam({ name: 'id', description: 'Cart item id (carts[]._id)' })
  @ApiOk('Removed', { success: true })
  @ApiNotFound('Cart item not found')
  async deleteCart(@Param('id') id: string, @Token() { identifier }: TokenDto) {
    await this.cartService.deleteCartItem(id, identifier);

    return { success: true };
  }
}
