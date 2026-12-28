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
  ApiAdminAuth,
  ApiBadRequest,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { AnyAdmin } from 'src/admin/admin-context';
import { AdminNotificationFilterDto } from '../dto/admin-notification.dto';
import { AdminNotificationService } from '../service/admin-notification.service';

const notification = {
  notificationId: '6b40c2d19e1d4a3b2c1d0f30',
  type: 'NEW_BOOKING_ORDER',
  section: 'BOOKINGS_ORDERS',
  title: 'New booking order',
  message: 'Acme Advertising - VAAD-BK-1098',
  subMessage: 'Esther Adeola',
  entityType: 'Order',
  entityId: '6b3f2a1c9e1d4a3b2c1d0f20',
  read: false,
  createdAt: '2026-12-28T10:24:00.000Z',
};

const pageExample = {
  count: 3,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  unreadCount: 2,
  foundItems: [
    notification,
    {
      ...notification,
      notificationId: '6b40c2d19e1d4a3b2c1d0f31',
      type: 'SERVICE_REQUEST_SUBMITTED',
      section: 'SERVICES',
      title: 'New service request',
      message: 'ARCON vetting: Launch product',
      subMessage: 'John Doe',
      entityType: 'ServiceRequest',
    },
    {
      ...notification,
      notificationId: '6b40c2d19e1d4a3b2c1d0f32',
      type: 'PAYMENT_RECEIVED',
      section: 'TRANSACTIONS',
      title: 'Payment received',
      message: 'Acme Advertising - VAAD-BK-1097',
      read: true,
    },
  ],
};

/** The admin bell and Notification page. */
@ApiTags('Admin Notifications')
@ApiAdminAuth()
@AnyAdmin()
@Controller('notifications/admins')
export class AdminNotificationController {
  constructor(private readonly service: AdminNotificationService) {}

  @Get()
  @ApiOperation({
    summary: 'Notifications (bell dropdown and Notification page)',
    description:
      "Newest first, paged. Made when a customer, media partner or the system does something (new booking, payment, partner sign-up, new board, service request, ...); a team member's own actions do not notify. Each admin sees only the sections their role can open (Super Admins see all), and only notifications made since they were added. unread=true lists only unread ones; section filters to one sidebar section. unreadCount is for the badge. Open the thing with entityType + entityId (Order, Billboard, MediaPartner, User, ServiceRequest, ...). Notifications are kept for 90 days.",
  })
  @ApiOkExamples('One page', {
    some: { summary: 'With notifications', value: pageExample },
    empty: {
      summary: 'Nothing yet',
      value: { ...pageExample, count: 0, unreadCount: 0, foundItems: [] },
    },
  })
  @ApiBadRequest()
  list(@Token() token: TokenDto, @Query() filter: AdminNotificationFilterDto) {
    return this.service.list(this.adminId(token), filter);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Unread count (bell badge)',
    description: 'Cheap enough to poll, e.g. every 30-60 seconds.',
  })
  @ApiOk('The badge number', { unreadCount: 2 })
  unreadCount(@Token() token: TokenDto) {
    return this.service.unreadCount(this.adminId(token));
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Mark all as read',
    description: 'Only for this admin; others keep their own read state.',
  })
  @ApiOk('updated is how many were unread', { updated: 2, unreadCount: 0 })
  markAllRead(@Token() token: TokenDto) {
    return this.service.markAllRead(this.adminId(token));
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Mark one as read (clicking it)',
    description:
      'Only for this admin. Returns the new unreadCount. Reading one twice is fine.',
  })
  @ApiParam({ name: 'id', description: 'notificationId' })
  @ApiOk('The new badge number', { unreadCount: 1 })
  @ApiNotFound('Notification not found')
  markRead(@Token() token: TokenDto, @Param('id') id: string) {
    return this.service.markRead(this.adminId(token), id);
  }

  private adminId(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
    return token.identifier;
  }
}
