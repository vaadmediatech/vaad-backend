import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiForbidden,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { UserNotificationFilterDto } from '../dto/user-notification.dto';
import { UserNotificationService } from '../service/user-notification.service';
import { userNotificationPageExample } from '../docs/user-notification.examples';

/** The customer's bell and Notification & Updates page. */
@ApiTags('My Notifications')
@ApiAuth()
@Controller('notifications/me')
export class UserNotificationController {
  constructor(private readonly service: UserNotificationService) {}

  @Get()
  @ApiOperation({
    summary: 'Notification & Updates (and the bell dropdown)',
    description:
      'Customer only. Newest first, paged. All Notifications, or unread=true for the Unread tab; search matches the title or message; category is the Filter (BOOKINGS, PAYMENTS, CAMPAIGNS, REFERRALS). unreadCount is the tab and badge number. Made when the customer books, pays, is refunded or earns a referral reward, when their booking is confirmed or cancelled, and when their campaign moves on (Live, ended, ...); plus reminders: Payment Reminder (an unpaid booking a day after it was made) and Campaign Expiring Soon (7 days before the end). Action: PAY (View Invoice / Resume & Pay for order entityId), VIEW_ORDER (GET /orders/{entityId}), VIEW_CAMPAIGN (booking entityId), RENEW (Renew Campaign for booking entityId), VIEW_REFERRALS. Kept 180 days.',
  })
  @ApiOkExamples('One page', {
    some: { summary: 'With notifications', value: userNotificationPageExample },
    empty: {
      summary: 'Nothing yet',
      value: {
        ...userNotificationPageExample,
        count: 0,
        totalPages: 0,
        unreadCount: 0,
        foundItems: [],
      },
    },
  })
  @ApiBadRequest()
  @ApiForbidden('Customer access required')
  list(@Token() token: TokenDto, @Query() filter: UserNotificationFilterDto) {
    return this.service.list(this.customerId(token), filter);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Unread count (bell badge)',
    description: 'Customer only. Cheap enough to poll every 30-60 seconds.',
  })
  @ApiOk('The badge number', { unreadCount: 2 })
  @ApiForbidden('Customer access required')
  unreadCount(@Token() token: TokenDto) {
    return this.service.unreadCount(this.customerId(token));
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all as read' })
  @ApiOk('updated is how many were unread', { updated: 2, unreadCount: 0 })
  @ApiForbidden('Customer access required')
  markAllRead(@Token() token: TokenDto) {
    return this.service.markAllRead(this.customerId(token));
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Mark one as read (opening it)',
    description: 'Returns the new unreadCount. Reading one twice is fine.',
  })
  @ApiParam({ name: 'id', description: 'notificationId' })
  @ApiOk('The new badge number', { unreadCount: 1 })
  @ApiNotFound('Notification not found')
  @ApiForbidden('Customer access required')
  markRead(@Token() token: TokenDto, @Param('id') id: string) {
    return this.service.markRead(this.customerId(token), id);
  }

  private customerId(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException('Customer access required');
    }
    return token.identifier;
  }
}
