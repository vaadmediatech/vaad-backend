import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiForbidden,
  ApiOk,
} from '@app/util/swagger/api-docs.decorators';
import { SettingsPageDto } from 'src/admin/dto/settings.dto';
import { myReferralsExample } from '../docs/pricing.examples';
import { ReferralService } from '../service/referral.service';

@ApiTags('Referrals')
@ApiAuth()
@Controller('referrals')
export class ReferralController {
  constructor(private readonly referrals: ReferralService) {}

  @Get('me')
  @ApiOperation({
    summary: 'My referral code and rewards',
    description:
      'referralCode is what the customer shares; a friend sends it as referralCode on POST /auth/users/sign-up. referredCount: customers who signed up with it. rewards (paged, newest first) are what was earned when they paid, as the Referral Commission settings give; totalEarned adds them up. Customers only.',
  })
  @ApiOk('My referrals', myReferralsExample)
  @ApiForbidden('Only customers have referral codes')
  mine(@Token() token: TokenDto, @Query() page: SettingsPageDto) {
    if (token?.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException('Only customers have referral codes');
    }
    return this.referrals.mine(token.identifier, page.page, page.limit);
  }
}
