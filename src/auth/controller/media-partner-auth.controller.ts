import { ConfigService } from '@nestjs/config';
import {
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Logger,
  NotFoundException,
  Post,
  Res,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import type { Response } from 'express';
import {
  ForgetPasswordDto,
  GenerateTokenDto,
  LoginDto,
  MediaPartnerSingUpDto,
  RefreshTokenDto,
  ResetPasswordWithTokenDto,
} from '../dto/user-auth.dto';
import {
  AuthService,
  base64Encode,
  randomDigits,
} from '../../../libs/util/src';
import { OtpService } from '../../../libs/util/src/otp/services/otp.service';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import {
  INVALID_RESET_LINK,
  PASSWORD_RULES,
  PasswordResetService,
  REUSED_PASSWORD,
  ResetAudienceEnum,
} from '../service/password-reset.service';
import { MediaPartnerService } from 'src/media-partner/service/media-partner.service';
import { PartnerVerificationStatusEnum } from 'src/media-partner/enum/partner-onboarding.enum';
import { verifyEmailTemplate } from 'src/notification/templates/account-emails';
import { addCookieResponse } from '../helper/add-cookies.helper';
import {
  ApiBadRequest,
  ApiConflict,
  ApiCreatedExamples,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { ApiCreatedResponse } from '@nestjs/swagger';
import {
  partnerEmailSentExamples,
  partnerResetSentExamples,
  partnerSessionExample,
  partnerSignUpExamples,
} from 'src/media-partner/docs/onboarding.examples';

const role = RolesEnum.MEDIA_PARTNER;
/** 403 for accounts that may not log in (after the password is right). */
function blockInactive(status: UserStatusEnum) {
  if (status === UserStatusEnum.SUSPENDED) {
    throw new ForbiddenException(
      'This account has been suspended. Contact VAAD support',
    );
  }
  if (status !== UserStatusEnum.ACTIVE) {
    throw new ForbiddenException('This account has been deactivated');
  }
}

/** Verify links work for 24 hours. */
const VERIFY_MINUTES = 24 * 60;

/**
 * Media partner accounts: Get Started (sign-up), the email link, login,
 * forgot and reset password. After the email link, the partner fills the
 * registration steps (see Media Partner Registration).
 */
@ApiTags('Media Partner Auth')
@Controller('auth/media-partners')
export class MediaAuthController {
  private readonly logger = new Logger(MediaAuthController.name);
  private readonly FRONTEND_MEDIA_PARTNER_BASEURL: string;
  private readonly showCodes: boolean;

  constructor(
    private readonly authService: AuthService,
    private readonly mediaPartnerService: MediaPartnerService,
    private readonly otpService: OtpService,
    configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
    private readonly passwordReset: PasswordResetService,
  ) {
    this.FRONTEND_MEDIA_PARTNER_BASEURL = configService.getOrThrow(
      'FRONTEND_MEDIA_PARTNER_BASEURL',
    );
    // Outside production, responses also carry the email codes for testing.
    this.showCodes =
      configService.get<string>('NODE_ENV') !== EnvTypeEnum.Production;
  }

  @Post('sign-up')
  @ApiOperation({
    summary: 'Get Started (create a media partner account)',
    description:
      'Creates the account and emails a verify link (valid 24 hours) to {FRONTEND_MEDIA_PARTNER_BASEURL}/auth/verify-email?data=<base64 {token, email}>. That page calls POST /auth/media-partners/generate-tokens with the token and email, which verifies the email and logs the partner in; then show the registration steps. 409 if the email is already used. Outside production the response also has token and link, for testing.',
  })
  @ApiBadRequest(
    'Agree to the Terms and Conditions and Privacy Policy',
    'password is not strong enough',
  )
  @ApiConflict('An account with this email already exists')
  @ApiCreatedExamples(
    'The new account (not verified yet)',
    partnerSignUpExamples,
  )
  async signUp(@Body() { password, ...data }: MediaPartnerSingUpDto) {
    const session =
      await this.mediaPartnerService.MediaPartnerModel.startSession();
    const token = randomDigits(10);
    let profile;
    try {
      profile = await session.withTransaction(async () => {
        const partner = await this.mediaPartnerService.createUser(
          {
            fullName: data.fullName.trim(),
            email: data.email,
            termsAndConditions: true,
            termsAcceptedAt: new Date(),
            verificationStatus: PartnerVerificationStatusEnum.NOT_SUBMITTED,
          },
          session,
        );
        await this.authService.signUp(partner._id.toString(), password);
        await this.otpService.hashAndSaveOtp(
          { email: partner.email, code: token, type: OtpTypeEnum.SIGN_UP },
          VERIFY_MINUTES,
          session,
        );
        return partner;
      });
    } finally {
      await session.endSession();
    }

    const link = this.verifyLink(profile.email, token);
    await this.sendEmail(
      profile.email,
      'Verify your VAAD email',
      verifyEmailTemplate(profile.fullName, link),
    );
    return { profile, ...(this.showCodes ? { token, link } : {}) };
  }

  @Post('resend-verification')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resend the verify link',
    description:
      'Emails a new verify link if the account exists and is not verified yet; the old link stops working. Always answers { success: true }, so it does not reveal which emails have accounts.',
  })
  @ApiBadRequest('email must be an email')
  @ApiOkExamples('Always success', partnerEmailSentExamples)
  async resendVerification(@Body() { email }: ForgetPasswordDto) {
    const partner = await this.mediaPartnerService
      .findOne({ email })
      .catch(() => null);
    if (
      partner &&
      !partner.deletedAt &&
      partner.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION
    ) {
      const token = randomDigits(10);
      await this.otpService.hashAndSaveOtp(
        { email: partner.email, code: token, type: OtpTypeEnum.SIGN_UP },
        VERIFY_MINUTES,
      );
      const link = this.verifyLink(partner.email, token);
      await this.sendEmail(
        partner.email,
        'Verify your VAAD email',
        verifyEmailTemplate(partner.fullName, link),
      );
      if (this.showCodes) return { success: true, token, link };
    }
    return { success: true };
  }

  @Post('login')
  @ApiOperation({
    summary: 'Log in',
    description:
      'Returns { status, data: { profile, tokens } } and sets the accessToken and refreshToken cookies. 401 for a wrong email or password; 403 when the email is not verified yet (offer Resend link), or the account is suspended ("This account has been suspended. Contact VAAD support") or deactivated.',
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
    description: 'Logged in. Use data.tokens.accessToken as the Bearer token.',
    schema: { example: partnerSessionExample },
  })
  @ApiBadRequest('email must be a string', 'password must be a string')
  async login(
    @Res() response: Response,
    @Body() { password, email }: LoginDto,
  ) {
    let partner: Awaited<ReturnType<MediaPartnerService['findOne']>>;
    let tokens: { accessToken: string; refreshToken: string };
    try {
      partner = await this.mediaPartnerService.findOne({ email });
      if (partner.deletedAt) throw new NotFoundException();
      tokens = await this.authService.login(partner._id.toString(), password, {
        email: partner.email,
        role,
      });
    } catch (error) {
      this.logger.warn(error);
      throw new UnauthorizedException('Email or password is not valid');
    }

    // Only after the password is right, so this does not reveal accounts.
    if (partner.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
      throw new ForbiddenException(
        'Verify your email before logging in. Check your inbox or ask for a new link',
      );
    }
    blockInactive(partner.status);
    addCookieResponse(response, tokens, { profile: partner });
  }

  @Post('/forget-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Forgot password',
    description:
      'Emails a reset link (valid 30 minutes) to {FRONTEND_MEDIA_PARTNER_BASEURL}/auth/reset-password?data=<base64 {token}>. The reset page decodes data and sends the token and the new password to POST /auth/media-partners/reset-password (no login). Always answers { success: true }, so it does not reveal which emails have accounts. Asking again makes the older link stop working. Outside production the response also has token and link, for testing.',
  })
  @ApiOkExamples('Always success', partnerResetSentExamples)
  @ApiBadRequest('email must be an email')
  async forgetPassword(@Body() { email }: ForgetPasswordDto) {
    const partner = await this.mediaPartnerService
      .findOne({ email })
      .catch(() => null);
    return this.passwordReset.sendLink(
      partner && !partner.deletedAt
        ? { email: partner.email, name: partner.fullName }
        : null,
      {
        baseUrl: this.FRONTEND_MEDIA_PARTNER_BASEURL,
        subject: 'Reset your VAAD password',
        audience: ResetAudienceEnum.MEDIA_PARTNER,
      },
    );
  }

  @Post('/generate-tokens')
  @ApiOperation({
    summary: 'Verify email (from the verify link)',
    description:
      'Send the token and email from the verify link. Verifies the email (the account becomes ACTIVE) and logs the partner in, like login. One use only. 401 if the link is wrong, used or expired. Reset links go to POST /auth/media-partners/reset-password instead.',
  })
  @ApiUnauthorizedResponse({
    description: 'This link is not valid or has expired. Ask for a new one',
    schema: {
      example: {
        statusCode: 401,
        message: 'This link is not valid or has expired. Ask for a new one',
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
      'Email verified (profile.status ACTIVE) and logged in. Next: GET /media-partners/me/registration to show the steps.',
    schema: { example: partnerSessionExample },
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
      const partner = await this.mediaPartnerService.findOne({
        email: address,
      });
      if (partner.deletedAt) throw new NotFoundException();
      if (partner.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
        partner.status = UserStatusEnum.ACTIVE;
        await partner.save();
      }
      blockInactive(partner.status);
      const tokens = await this.authService.generateTokens(
        partner._id.toString(),
        { email: partner.email, role },
      );
      addCookieResponse(response, tokens, { profile: partner });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      this.logger.error((error as Error).message);
      throw new UnauthorizedException(
        'This link is not valid or has expired. Ask for a new one',
      );
    }
  }

  @Post('/refresh-tokens')
  @ApiOperation({
    summary: 'New tokens from a refresh token',
    description:
      'Returns { status, data: { profile, tokens } } and resets the cookies.',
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
    schema: { example: partnerSessionExample },
  })
  @ApiBadRequest('refreshToken should not be empty')
  async refreshTokens(
    @Res() response: Response,
    @Body() { refreshToken }: RefreshTokenDto,
  ) {
    try {
      const { identifier, ...tokens } =
        await this.authService.refreshToken(refreshToken);

      const user =
        await this.mediaPartnerService.MediaPartnerModel.findById(identifier);
      // Suspended or deleted partners cannot keep a session going.
      if (!user || user.deletedAt) throw new NotFoundException();
      blockInactive(user.status);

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
    description: `No login needed. The reset link is {FRONTEND_MEDIA_PARTNER_BASEURL}/auth/reset-password?data=<base64 JSON>; decode data to get { token } and send it with the new password (no email needed: the token identifies the account; Confirm Password is checked on the page). The link works once, for 30 minutes. The new password must differ from the current one (400, and the link keeps working so they can try another). On success the partner is logged out everywhere and logs in with the new password. ${PASSWORD_RULES}`,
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
      ResetAudienceEnum.MEDIA_PARTNER,
      async (address) => {
        const partner = await this.mediaPartnerService
          .findOne({ email: address })
          .catch(() => null);
        return partner && !partner.deletedAt ? partner._id.toString() : null;
      },
    );
  }

  private verifyLink(email: string, token: string) {
    return `${this.FRONTEND_MEDIA_PARTNER_BASEURL}/auth/verify-email?data=${base64Encode(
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
