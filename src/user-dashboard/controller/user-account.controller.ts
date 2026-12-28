import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { REUSED_PASSWORD } from 'src/auth/service/password-reset.service';
import {
  myProfileExample,
  myTransactionsExample,
  myTransactionStatsEmptyExample,
  myTransactionStatsExample,
} from '../docs/user-booking.examples';
import {
  ChangeMyPasswordDto,
  UpdateMyProfileDto,
  UserTransactionFilterDto,
} from '../dto/user-account.dto';
import {
  PASSWORDS_DO_NOT_MATCH,
  UserAccountService,
  WRONG_OLD_PASSWORD,
} from '../service/user-account.service';
import { UserTransactionService } from '../service/user-transaction.service';

/** Rejects fields the form does not have (email, status, ...). */
const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function customerId(token: TokenDto) {
  if (token?.data?.role !== RolesEnum.USER) {
    throw new ForbiddenException('Customer access required');
  }
  return token.identifier;
}

/** The customer's Settings page. */
@ApiTags('My Settings')
@ApiAuth()
@ApiForbidden('Customer access required')
@ApiNotFound('Customer not found (the account was deleted)')
@Controller('account/me')
export class UserAccountController {
  constructor(private readonly service: UserAccountService) {}

  @Get()
  @ApiOperation({
    summary: 'Personal Information',
    description:
      'firstName and lastName (from the saved full name), email (read only), phoneNumber, and the photo: avatar is a signed link (1 hour) to show; avatarUrl is the stored link. Both null when there is no photo.',
  })
  @ApiOk('The profile', myProfileExample)
  get(@Token() token: TokenDto) {
    return this.service.get(customerId(token));
  }

  @Patch()
  @ApiOperation({
    summary: 'Personal Information > Save changes',
    description:
      'Send only what changed: firstName, lastName, phoneNumber (with the country code from the flag picker), avatarUrl (fileUrl from POST /files/uploads; null removes it). Email cannot be changed here; unknown fields are rejected. Cancel just reloads GET /account/me. Returns the profile.',
  })
  @ApiBody({
    type: UpdateMyProfileDto,
    examples: {
      details: {
        summary: 'Personal information',
        value: {
          firstName: 'John',
          lastName: 'Doe',
          phoneNumber: '+2349085678333',
        },
      },
      photo: {
        summary: 'New photo (fileUrl from POST /files/uploads)',
        value: {
          avatarUrl:
            'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/avatar.jpg',
        },
      },
      removePhoto: { summary: 'Remove photo', value: { avatarUrl: null } },
    },
  })
  @ApiOk('The updated profile', myProfileExample)
  @ApiBadRequest(
    'Enter your first name',
    'Enter a valid phone number',
    'property email should not exist',
  )
  update(@Token() token: TokenDto, @Body(strictBody) dto: UpdateMyProfileDto) {
    return this.service.update(customerId(token), dto);
  }

  @Patch('password')
  @ApiOperation({
    summary: 'Password & Security > Save (Change Password)',
    description:
      'Old password, new password and confirm password. The new password must be strong (at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol) and differ from the old one. The current session stays signed in; the next login uses the new password. Forgot it? POST /auth/users/forget-password.',
  })
  @ApiBody({
    type: ChangeMyPasswordDto,
    examples: {
      change: {
        summary: 'Change password',
        value: {
          oldPassword: 'Old-Pass-123!',
          newPassword: 'New-Pass-456!',
          confirmPassword: 'New-Pass-456!',
        },
      },
    },
  })
  @ApiOk('Changed', { success: true })
  @ApiBadRequest(
    WRONG_OLD_PASSWORD,
    PASSWORDS_DO_NOT_MATCH,
    REUSED_PASSWORD,
    'password is not strong enough',
  )
  changePassword(
    @Token() token: TokenDto,
    @Body(strictBody) dto: ChangeMyPasswordDto,
  ) {
    return this.service.changePassword(customerId(token), dto);
  }
}

/** The customer's Transaction page. */
@ApiTags('My Transactions')
@ApiAuth()
@ApiForbidden('Customer access required')
@Controller('transactions/me')
export class UserTransactionController {
  constructor(private readonly service: UserTransactionService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Transaction cards',
    description:
      'Total Paid (totalPaid): every successful payment, in naira; totalRefunded is what was refunded of it. Outstanding (outstanding): unpaid orders that can still be paid (as Outstanding Payment on the dashboard), with how many (outstandingOrders). All 0 is the empty state.',
  })
  @ApiOkExamples('The two cards', {
    some: { summary: 'With payments', value: myTransactionStatsExample },
    empty: {
      summary: 'No transactions yet',
      value: myTransactionStatsEmptyExample,
    },
  })
  getStats(@Token() token: TokenDto) {
    return this.service.getStats(customerId(token));
  }

  @Get()
  @ApiOperation({
    summary: 'Transaction History table',
    description:
      'The customer\'s payments, newest first, paged. Columns: Transaction ID (reference), Board (board.name with board.kind, e.g. "Static board", underneath; otherBoards counts the rest of a multi-board order), Date (date: when paid, else when the payment was started), Amount (amount), Status (status: PAID, PENDING, REFUNDED, PARTIALLY_REFUNDED; FAILED only when filtered). A Pending row is a Paystack checkout not finished: pay again from My Bookings or Outstanding Payment. An empty first page is "No Transactions Yet".',
  })
  @ApiOk('One page of transactions', myTransactionsExample)
  @ApiBadRequest('from must be on or before to')
  list(@Token() token: TokenDto, @Query() filter: UserTransactionFilterDto) {
    return this.service.list(customerId(token), filter);
  }
}
