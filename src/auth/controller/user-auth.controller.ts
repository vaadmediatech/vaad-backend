import { ConfigService } from '@nestjs/config';
import {
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import { customerVerifyEmailTemplate } from 'src/notification/templates/account-emails';
import {
  Body,
  ForbiddenException,
  Controller,
  HttpCode,
  Logger,
  Post,
  Res,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import {
  ForgetPasswordDto,
  GenerateTokenDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordWithTokenDto,
  UserSingUpDto,
} from '../dto/user-auth.dto';
import { UsersService } from '../../users/service/users.service';
import {
  AuthService,
  base64Encode,
  randomDigits,
} from '../../../libs/util/src';
import { OtpService } from '../../../libs/util/src/otp/services/otp.service';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { UserTemplateService } from '../service/user-template.service';
import type { Response } from 'express';
import { addCookieResponse } from '../helper/add-cookies.helper';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { ReferralService } from 'src/pricing/service/referral.service';
import {
  ApiBadRequest,
  ApiConflict,
  ApiCreatedExamples,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  customerResetSentExamples,
  customerSessionExample,
  customerSignUpExamples,
  customerVerifySentExamples,
} from '../docs/customer-auth.examples';
import {
  INVALID_RESET_LINK,
  PASSWORD_RULES,
  PasswordResetService,
  REUSED_PASSWORD,
  ResetAudienceEnum,
} from '../service/password-reset.service';

const role = RolesEnum.USER;

/** Verify links work for 24 hours. */
const VERIFY_MINUTES = 24 * 60;
const INVALID_LINK = 'This link is not valid or has expired. Ask for a new one';

@ApiTags('User Auth')
@Controller('auth/users')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);
  private readonly FRONTEND_USER_BASEURL: string;
  private readonly showCodes: boolean;

  constructor(
    private readonly authService: AuthService,
    private readonly userService: UsersService,
    private readonly otpService: OtpService,
    private readonly configService: ConfigService,
    private readonly userTemplateService: UserTemplateService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
    private readonly passwordReset: PasswordResetService,
    private readonly referralService: ReferralService,
  ) {
    this.FRONTEND_USER_BASEURL = configService.getOrThrow(
      'FRONTEND_USER_BASEURL',
    );
    // Outside production, responses also carry the email codes for testing.
    this.showCodes =
      configService.get<string>('NODE_ENV') !== EnvTypeEnum.Production;
  }

  @Post('sign-up')
  @ApiOperation({
    summary: 'Sign up (create a customer account)',
    description:
      'Creates the account and emails a verify link (valid 24 hours) to {FRONTEND_USER_BASEURL}/auth/verify-email?data=<base64 {token, email}>. That page sends the token and email to POST /auth/users/generate-tokens, which verifies the email and logs the customer in. Until then login answers 403. 409 if the email is already used. Optional referralCode links the account to the customer who referred them (see GET /referrals/me); a code that does not exist is refused with 400 before anything is saved. Outside production the response also has token and link, for testing; in production the link only comes by email.',
  })
  @ApiCreatedExamples('The new account', customerSignUpExamples)
  @ApiConflict('An account with this email already exists')
  @ApiBadRequest(
    'password is not strong enough',
    'This referral code is not valid',
  )
  async userSignUp(
    @Body() { password, referralCode, ...signUpData }: UserSingUpDto,
  ) {
    // Checked before anything is saved: a wrong code stops the sign up.
    const referredBy = await this.referralService.referrerOf(referralCode);
    const session = await this.userService.UserModel.startSession();
    const created = await session
      .withTransaction(async () => {
        const user = await this.userService.createUser(
          { ...signUpData, ...(referredBy ? { referredBy } : {}) },
          session,
        );
        await this.authService.signUp(user._id.toString(), password);
        const token = randomDigits(10);
        await this.otpService.hashAndSaveOtp(
          { email: user.email, code: token, type: OtpTypeEnum.SIGN_UP },
          VERIFY_MINUTES,
          session,
        );
        return { profile: user, token };
      })
      .finally(() => session.endSession());

    const { profile, token } = created;
    const link = this.verifyLink(profile.email, token);
    await this.sendEmail(
      profile.email,
      'Verify your VAAD email',
      customerVerifyEmailTemplate(profile.fullName, link),
    );
    return { profile, ...(this.showCodes ? { token, link } : {}) };
  }

  @Post('resend-verification')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resend the verify link',
    description:
      'Emails a new verify link if the account exists and is not verified yet; the old link stops working. Always answers { success: true }, so it does not reveal which emails have accounts. Outside production the response also has token and link when one was sent.',
  })
  @ApiBadRequest('email must be an email')
  @ApiOkExamples('Always success', customerVerifySentExamples)
  async resendVerification(@Body() { email }: ForgetPasswordDto) {
    const user = await this.userService.findOne({ email }).catch(() => null);
    if (
      !user ||
      user.deletedAt ||
      user.status !== UserStatusEnum.AWAITING_EMAIL_VERIFICATION
    ) {
      return { success: true };
    }
    const token = randomDigits(10);
    await this.otpService.hashAndSaveOtp(
      { email: user.email, code: token, type: OtpTypeEnum.SIGN_UP },
      VERIFY_MINUTES,
    );
    const link = this.verifyLink(user.email, token);
    await this.sendEmail(
      user.email,
      'Verify your VAAD email',
      customerVerifyEmailTemplate(user.fullName, link),
    );
    return { success: true, ...(this.showCodes ? { token, link } : {}) };
  }

  @Post('login')
  @ApiOperation({
    summary: 'Log in',
    description:
      'Returns { status, data: { profile, tokens } } and sets the accessToken and refreshToken cookies. 401 for a wrong email or password. 403 when the email is not verified yet (offer Resend link: POST /auth/users/resend-verification), or "This account has been deactivated". Both 403s come only after the right password, so they do not reveal accounts.',
  })
  @ApiUnauthorizedResponse({
    description: 'Email or password is not valid',
    schema: {
      example: {
        statusCode: 401,
        message: 'Email or password is not valid',
        error: 'Unauthorized',
      },
    },
  })
  @ApiForbiddenResponse({
    description:
      'Verify your email before logging in. Check your inbox or ask for a new link',
    schema: {
      example: {
        statusCode: 403,
        message:
          'Verify your email before logging in. Check your inbox or ask for a new link',
        error: 'Forbidden',
      },
    },
  })
  @ApiCreatedResponse({
    description:
      'Logged in. Use data.tokens.accessToken as the Bearer token (the cookies are set too).',
    schema: { example: customerSessionExample },
  })
  @ApiBadRequest('email must be a string', 'password must be a string')
  async login(
    @Res() response: Response,
    @Body() { password, email }: LoginDto,
  ) {
    let user: Awaited<ReturnType<UsersService['findOne']>>;
    let tokens: { accessToken: string; refreshToken: string };
    try {
      user = await this.userService.findOne({ email });
      if (user.deletedAt) throw new UnauthorizedException();
      tokens = await this.authService.login(user._id.toString(), password, {
        email: user.email,
        role,
      });
    } catch (error) {
      this.logger.warn(error);
      throw new UnauthorizedException('Email or password is not valid');
    }

    // Only after the password is right, so this does not reveal accounts.
    if (user.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
      throw new ForbiddenException(
        'Verify your email before logging in. Check your inbox or ask for a new link',
      );
    }
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException('This account has been deactivated');
    }
    addCookieResponse(response, tokens, { profile: user });
  }

  @Post('/forget-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Forgot password',
    description:
      'Emails a reset link (valid 30 minutes) to {FRONTEND_USER_BASEURL}/auth/reset-password?data=<base64 {token}>. The reset page decodes data and sends the token and the new password to POST /auth/users/reset-password (no login). Always answers { success: true }, so it does not reveal which emails have accounts. Asking again makes the older link stop working. Outside production the response also has token and link, for testing.',
  })
  @ApiOkExamples('Always success', customerResetSentExamples)
  @ApiBadRequest('email must be an email')
  async forgetPassword(@Body() { email }: ForgetPasswordDto) {
    const user = await this.userService.findOne({ email }).catch(() => null);
    return this.passwordReset.sendLink(
      user ? { email: user.email, name: user.fullName } : null,
      {
        baseUrl: this.FRONTEND_USER_BASEURL,
        subject: 'Reset your VAAD password',
        audience: ResetAudienceEnum.CUSTOMER,
      },
    );
  }

  @Post('/generate-tokens')
  @ApiOperation({
    summary: 'Verify email (from the verify link)',
    description:
      'Send the token and email from the verify link. Verifies the email (the account becomes ACTIVE, and the welcome email is sent) and logs the customer in, like login. One use only. 401 if the link is wrong, used or expired: offer POST /auth/users/resend-verification. Reset links go to POST /auth/users/reset-password instead.',
  })
  @ApiUnauthorizedResponse({
    description: INVALID_LINK,
    schema: {
      example: {
        statusCode: 401,
        message: INVALID_LINK,
        error: 'Unauthorized',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'This account has been deactivated',
    schema: {
      example: {
        statusCode: 403,
        message: 'This account has been deactivated',
        error: 'Forbidden',
      },
    },
  })
  @ApiCreatedResponse({
    description:
      'Email verified (profile.status ACTIVE) and logged in. Use data.tokens.accessToken as the Bearer token.',
    schema: { example: customerSessionExample },
  })
  @ApiBadRequest('email must be an email', 'token should not be empty')
  async generateTokens(
    @Res() response: Response,
    @Body() { token, email }: GenerateTokenDto,
  ) {
    try {
      const address = email.trim().toLowerCase();
      await this.otpService.verifyHashedOtp({
        email: address,
        code: token,
        type: OtpTypeEnum.SIGN_UP,
      });
      const user = await this.userService.findOne({ email: address });
      if (user.deletedAt) throw new UnauthorizedException();
      if (user.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
        user.status = UserStatusEnum.ACTIVE;
        user.verifiedAt = new Date();
        await user.save();
        await this.sendEmail(
          user.email,
          'Welcome to VAAD',
          this.userTemplateService.getSignUp({
            email: user.email,
            name: user.fullName || 'Esteemed Customer',
          }),
        );
      }
      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new ForbiddenException('This account has been deactivated');
      }
      const tokens = await this.authService.generateTokens(
        user._id.toString(),
        { email: user.email, role },
      );
      addCookieResponse(response, tokens, { profile: user });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      this.logger.error((error as Error).message);
      throw new UnauthorizedException(INVALID_LINK);
    }
  }

  @Post('/refresh-tokens')
  @ApiOperation({
    summary: 'New tokens from a refresh token',
    description:
      'Send the refreshToken from login. Returns { status, data: { profile, tokens } } with a new pair and resets the cookies. 401 if the refresh token is wrong or expired, or the account was deleted: send the customer to login. 403 if the account is deactivated.',
  })
  @ApiForbiddenResponse({
    description: 'This account has been deactivated',
    schema: {
      example: {
        statusCode: 403,
        message: 'This account has been deactivated',
        error: 'Forbidden',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid token',
    schema: {
      example: {
        statusCode: 401,
        message: 'Invalid token',
        error: 'Unauthorized',
      },
    },
  })
  @ApiCreatedResponse({
    description: 'New tokens',
    schema: { example: customerSessionExample },
  })
  @ApiBadRequest('refreshToken should not be empty')
  async refreshTokens(
    @Res() response: Response,
    @Body() { refreshToken }: RefreshTokenDto,
  ) {
    try {
      const { identifier, ...tokens } =
        await this.authService.refreshToken(refreshToken);

      const user = await this.userService.UserModel.findById(identifier);
      // Deleted, unverified or deactivated customers cannot keep a session going.
      if (!user || user.deletedAt) throw new UnauthorizedException();
      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new ForbiddenException('This account has been deactivated');
      }

      addCookieResponse(response, tokens, { profile: user });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      this.logger.error(error);
      throw new UnauthorizedException('Invalid token');
    }
  }

  @Post('/reset-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reset password (from the email link)',
    description: `No login needed. The reset link is {FRONTEND_USER_BASEURL}/auth/reset-password?data=<base64 JSON>; decode data to get { token } and send it with the new password (no email needed: the token identifies the account; Confirm Password is checked on the page). The link works once, for 30 minutes. The new password must differ from the current one (400, and the link keeps working so they can try another). On success the customer is logged out everywhere and logs in with the new password. ${PASSWORD_RULES}`,
  })
  @ApiOk('Password changed; log in with the new one', { success: true })
  @ApiBadRequest(
    REUSED_PASSWORD,
    'password is not strong enough',
    'token should not be empty',
    'property email should not exist',
  )
  @ApiUnauthorizedResponse({
    description: INVALID_RESET_LINK,
    schema: {
      example: {
        statusCode: 401,
        message: INVALID_RESET_LINK,
        error: 'Unauthorized',
      },
    },
  })
  resetPassword(
    // Only token and password: anything else (such as email) is a 400.
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: ResetPasswordWithTokenDto,
  ) {
    return this.passwordReset.reset(
      dto,
      ResetAudienceEnum.CUSTOMER,
      async (address) => {
        const user = await this.userService
          .findOne({ email: address })
          .catch(() => null);
        return user ? user._id.toString() : null;
      },
    );
  }

  private verifyLink(email: string, token: string) {
    return `${this.FRONTEND_USER_BASEURL}/auth/verify-email?data=${base64Encode(
      JSON.stringify({ token, email }),
    )}`;
  }

  private async sendEmail(email: string, subject: string, template: string) {
    try {
      await this.emailQueue.add('send-email', { email, subject, template });
    } catch (error) {
      this.logger.error(`Could not queue "${subject}" email: ${String(error)}`);
    }
  }
}
