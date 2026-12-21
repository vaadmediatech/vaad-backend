import { ConfigService } from '@nestjs/config';
import {
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ForbiddenException,
  Body,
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
  CreateAdminDto,
  GenerateTokenDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordWithTokenDto,
} from '../dto/user-auth.dto';
import {
  INVALID_RESET_LINK,
  PASSWORD_RULES,
  PasswordResetService,
  REUSED_PASSWORD,
  ResetAudienceEnum,
} from '../service/password-reset.service';
import {
  ApiBadRequest,
  ApiConflict,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  AuthService,
  base64Encode,
  randomDigits,
  Token,
} from '../../../libs/util/src';
import type { TokenDto } from '../../../libs/util/src/auth/dto/token.dto';
import { OtpService } from '../../../libs/util/src/otp/services/otp.service';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { AdminService } from 'src/admin/service/admin.service';
import { addCookieResponse } from '../helper/add-cookies.helper';
import type { Response } from 'express';
import { ApiAuth } from '@app/util/swagger/api-docs.decorators';
import { TeamService } from 'src/admin/service/team.service';
import {
  AcceptInvitationDto,
  InvitationTokenDto,
} from 'src/admin/dto/settings.dto';
import { INVALID_INVITE_LINK } from 'src/admin/enum/admin-access.enum';
import { invitationExample } from 'src/admin/docs/settings.examples';
import { isSuperAdmin } from 'src/admin/schema/admin.schema';
import { AnyAdmin } from 'src/admin/admin-context';

const role = RolesEnum.ADMIN;

/** login and refresh-tokens answer like this. */
const adminSessionExample = {
  status: 'SUCCESS',
  data: {
    profile: {
      _id: '6b0d5cf101f96dedc4985bee',
      fullName: 'Ops Admin',
      email: 'ops@vaad.example',
      status: 'ACTIVE',
      deletedAt: null,
    },
    tokens: {
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.access',
      refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.refresh',
    },
  },
};

@ApiTags('Admin Auth')
@Controller('auth/admins')
export class AdminAuthController {
  private readonly logger = new Logger(AdminAuthController.name);
  private readonly FRONTEND_ADMIN_BASEURL: string;

  constructor(
    private readonly authService: AuthService,
    private readonly adminService: AdminService,
    private readonly otpService: OtpService,
    private readonly configService: ConfigService,
    private readonly passwordReset: PasswordResetService,
    private readonly teamService: TeamService,
  ) {
    this.FRONTEND_ADMIN_BASEURL = configService.getOrThrow(
      'FRONTEND_ADMIN_BASEURL',
    );
  }

  @Post('create')
  @AnyAdmin()
  @ApiAuth()
  @ApiOperation({
    summary: 'Create an admin',
    description:
      'Super Admin token only (team members get 403: invite them from Settings with POST /settings/team-members instead). Creates a Super Admin with a starting password and returns a verify link to {FRONTEND_ADMIN_BASEURL}/auth/verify-email?data=<base64 {token, email}>. No email is sent yet: pass the link to the new admin. Their verify page sends the token and email to POST /auth/admins/generate-tokens (verifies and logs them in). Until then their login answers 403. 409 if the email is already used.',
  })
  @ApiCreatedResponse({
    description:
      'The new admin (status AWAITING_EMAIL_VERIFICATION) and their verify link',
    schema: {
      example: {
        profile: {
          ...adminSessionExample.data.profile,
          status: 'AWAITING_EMAIL_VERIFICATION',
        },
        token: '7K2M4Q1ZXB',
        link: 'https://admin.vaad.example/auth/verify-email?data=eyJ0b2tlbiI6IjdLMk00UTFaWEIiLCJlbWFpbCI6Im9wc0B2YWFkLmV4YW1wbGUifQ==',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Admin access required',
    schema: {
      example: {
        statusCode: 403,
        message: 'Admin access required',
        error: 'Forbidden',
      },
    },
  })
  @ApiBadRequest('email must be an email', 'password is not strong enough')
  @ApiConflict('An account with this email already exists')
  async userSignUp(
    @Body() { password, ...signUpData }: CreateAdminDto,
    @Token() token: TokenDto,
  ) {
    // Only an admin may create another admin, and this makes a Super
    // Admin: only Super Admins may do it.
    if (token?.data?.role !== role) {
      throw new ForbiddenException('Admin access required');
    }
    const requester = await this.adminService.AdminModel.findById(
      token.identifier,
    )
      .select('superAdmin role')
      .lean()
      .exec();
    if (!isSuperAdmin(requester)) {
      throw new ForbiddenException('Only a Super Admin can add Super Admins');
    }
    const session = await this.adminService.AdminModel.startSession();
    return session.withTransaction(async () => {
      const user = await this.adminService.createUser(
        { ...signUpData, superAdmin: true },
        session,
      );

      await this.authService.signUp(user._id.toString(), password);

      const token = randomDigits(10);

      this.logger.debug(JSON.stringify({ token }));

      await this.otpService.hashAndSaveOtp({
        email: user.email,
        code: token,
        type: OtpTypeEnum.SIGN_UP,
      });

      //TODO send sign up email to user
      const encodedEmailData = base64Encode(
        JSON.stringify({ token, email: signUpData.email }),
      );
      const link = `${this.FRONTEND_ADMIN_BASEURL}/auth/verify-email?data=${encodedEmailData}`;

      return { profile: user, token, link };
    });
  }

  @Post('login')
  @ApiOperation({
    summary: 'Log in',
    description:
      'Returns { status, data: { profile, tokens } } and sets the accessToken and refreshToken cookies. 401 for a wrong email or password, or a deleted admin. 403 when the admin has not verified their email yet, or the account is deactivated. Both 403s come only after the right password, so they do not reveal which emails are admins.',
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
      'Verify your email before logging in' +
      ', or This account has been deactivated',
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
      'Logged in. Use data.tokens.accessToken as the Bearer token (the cookies are set too).',
    schema: { example: adminSessionExample },
  })
  @ApiBadRequest('email must be a string', 'password must be a string')
  async login(
    @Res() response: Response,
    @Body() { password, email }: LoginDto,
  ) {
    let user: Awaited<ReturnType<AdminService['findOne']>>;
    let tokens: { accessToken: string; refreshToken: string };
    try {
      user = await this.adminService.findOne({ email });
      if (user.deletedAt) throw new UnauthorizedException();
      tokens = await this.authService.login(user._id.toString(), password, {
        email: user.email,
        role,
      });
    } catch (error) {
      this.logger.warn(error);
      throw new UnauthorizedException('Email or password is not valid');
    }

    // Only after the password is right, so this does not reveal admins.
    if (user.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
      throw new ForbiddenException('Verify your email before logging in');
    }
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException('This account has been deactivated');
    }
    await this.adminService.AdminModel.updateOne(
      { _id: user._id },
      { $set: { lastActiveAt: new Date() } },
      { timestamps: false },
    ).exec();
    addCookieResponse(response, tokens, { profile: user });
  }

  @Post('/invitations/details')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept invitation page: who it is for',
    description:
      'No login needed. The invitation link is {FRONTEND_ADMIN_BASEURL}/auth/accept-invite?data=<base64 JSON>; decode data to get { token } and send it. Returns the invited email, name and role, to show on the set-password page. 401 if the link is unknown, used, expired, or the member was deleted.',
  })
  @ApiOk('The invitation', invitationExample)
  @ApiBadRequest('token should not be empty')
  @ApiUnauthorizedResponse({
    description: INVALID_INVITE_LINK,
    schema: {
      example: {
        statusCode: 401,
        message: INVALID_INVITE_LINK,
        error: 'Unauthorized',
      },
    },
  })
  invitationDetails(
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    { token }: InvitationTokenDto,
  ) {
    return this.teamService.invitation(token);
  }

  @Post('/invitations/accept')
  @ApiOperation({
    summary: 'Accept invitation: set password and sign in',
    description:
      'No login needed. Send the token from the invitation link and the password they chose. The member becomes ACTIVE and is signed in: answers like login ({ status, data: { profile, tokens } }, and sets the cookies). The link works once. ' +
      PASSWORD_RULES,
  })
  @ApiCreatedResponse({
    description: 'Joined and signed in',
    schema: { example: adminSessionExample },
  })
  @ApiBadRequest('password is not strong enough', 'token should not be empty')
  @ApiUnauthorizedResponse({
    description: INVALID_INVITE_LINK,
    schema: {
      example: {
        statusCode: 401,
        message: INVALID_INVITE_LINK,
        error: 'Unauthorized',
      },
    },
  })
  async acceptInvitation(
    @Res() response: Response,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    { token, password }: AcceptInvitationDto,
  ) {
    const member = await this.teamService.accept(token, password);
    const tokens = await this.authService.generateTokens(
      member._id.toString(),
      { email: member.email, role },
    );
    addCookieResponse(response, tokens, { profile: member });
  }

  @Post('/forget-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Forgot password',
    description:
      'Emails a reset link (valid 30 minutes) to {FRONTEND_ADMIN_BASEURL}/auth/reset-password?data=<base64 {token}>. The reset page decodes data and sends the token and the new password to POST /auth/admins/reset-password. Always answers { success: true }, so it does not reveal which emails are admins. Asking again makes the older link stop working. Outside production the response also has token and link, for testing.',
  })
  @ApiOkExamples('Always success', {
    sent: { summary: 'In production', value: { success: true } },
    testing: {
      summary: 'Outside production (for testing)',
      value: {
        success: true,
        token: 'q3Xr9mJb2kVd7sQwYt1LzN8cH5pE0aUfGiRoKy4xBvM',
        link: 'https://admin.vaad.example/auth/reset-password?data=eyJ0b2tlbiI6InEzWHI5bUpiMmtWZDdzUXdZdDFMek44Y0g1cEUwYVVmR2lSb0t5NHhCdk0ifQ==',
      },
    },
  })
  @ApiBadRequest('email must be an email')
  async forgetPassword(@Body() { email }: ForgetPasswordDto) {
    const admin = await this.adminService.findOne({ email }).catch(() => null);
    return this.passwordReset.sendLink(
      admin ? { email: admin.email, name: admin.fullName } : null,
      {
        baseUrl: this.FRONTEND_ADMIN_BASEURL,
        subject: 'Reset your VAAD admin password',
        audience: ResetAudienceEnum.ADMIN,
      },
    );
  }

  @Post('/generate-tokens')
  @ApiOperation({
    summary: 'Verify email (from the verify link)',
    description:
      'Send the token and email from the verify link that POST /auth/admins/create returned. Verifies the email (status ACTIVE) and logs the admin in, like login. One use only. Reset links go to POST /auth/admins/reset-password instead.',
  })
  @ApiCreatedResponse({
    description:
      'Verified and logged in. Use data.tokens.accessToken as the Bearer token.',
    schema: { example: adminSessionExample },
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
  @ApiBadRequest('email must be an email', 'token should not be empty')
  async generateTokens(
    @Res() response: Response,
    @Body() { token, email }: GenerateTokenDto,
  ) {
    try {
      await this.otpService.verifyHashedOtp({
        email,
        code: token,
        type: OtpTypeEnum.SIGN_UP,
      });
      const user = await this.adminService.findOne({ email });
      user.status = UserStatusEnum.ACTIVE;
      await user.save();
      const tokens = await this.authService.generateTokens(
        user._id.toString(),
        {
          email,
          role,
        },
      );
      addCookieResponse(response, tokens, { profile: user });
    } catch (error) {
      this.logger.error(error.message);
      throw new UnauthorizedException('Invalid token');
    }
  }

  @Post('/refresh-tokens')
  @ApiOperation({
    summary: 'New tokens from a refresh token',
    description:
      'Send the refreshToken from login. Returns { status, data: { profile, tokens } } with a new pair and resets the cookies. 401 if the refresh token is wrong or expired, or the admin was deleted: send them to login. 403 if the admin account is not active.',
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
    description: 'New tokens',
    schema: { example: adminSessionExample },
  })
  @ApiBadRequest('refreshToken should not be empty')
  async refreshTokens(
    @Res() response: Response,
    @Body() { refreshToken }: RefreshTokenDto,
  ) {
    try {
      const { identifier, ...tokens } =
        await this.authService.refreshToken(refreshToken);

      const user = await this.adminService.AdminModel.findById(identifier);
      // Deleted or inactive admins cannot keep a session going.
      if (!user || user.deletedAt) throw new UnauthorizedException();
      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new ForbiddenException('This account has been deactivated');
      }
      addCookieResponse(response, tokens, { profile: user });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      this.logger.error((error as Error).message);
      throw new UnauthorizedException('Invalid token');
    }
  }

  @Post('/reset-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reset password (from the email link)',
    description:
      'No login needed. The reset link is {FRONTEND_ADMIN_BASEURL}/auth/reset-password?data=<base64 JSON>; decode data to get { token } and send it with the new password (no email needed: the token identifies the account). The link works once, for 30 minutes. On success the admin is logged out everywhere and logs in with the new password. The new password must differ from the current one (400, and the link keeps working so they can try another). ' +
      PASSWORD_RULES,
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
      ResetAudienceEnum.ADMIN,
      async (address) => {
        const admin = await this.adminService
          .findOne({ email: address })
          .catch(() => null);
        return admin ? admin._id.toString() : null;
      },
    );
  }
}
