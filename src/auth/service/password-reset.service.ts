import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AuthService } from '@app/util/auth/service/auth.service';
import { CacheService } from '@app/util/cache/service/cache.services';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import { base64Encode, randomDigits } from '@app/util';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { OtpService } from '@app/util/otp/services/otp.service';
import { resetPasswordTemplate } from 'src/notification/templates/account-emails';

/** Reset links work for 30 minutes. */
export const RESET_MINUTES = 30;
export const INVALID_RESET_LINK =
  'This link is not valid or has expired. Ask for a new one';
export const REUSED_PASSWORD = "Choose a password you haven't used before";
export const PASSWORD_RULES =
  'Password rules: at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.';

/**
 * Forgot and reset password, the same for customers, media partners and
 * admins: Forgot password emails {frontend}/auth/reset-password?data=
 * <base64 {token, email}>; the reset page sends token, email and the new
 * password to reset-password, with no login.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly showCodes: boolean;

  constructor(
    private readonly otpService: OtpService,
    private readonly authService: AuthService,
    private readonly cacheService: CacheService,
    configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {
    // Outside production, responses also carry the code, for testing.
    this.showCodes =
      configService.get<string>('NODE_ENV') !== EnvTypeEnum.Production;
  }

  /**
   * Emails a reset link to an existing account. The answer is the same
   * whether or not the account exists (pass null), so it reveals nothing.
   */
  async sendLink(
    account: { email: string; name?: string | null } | null,
    { baseUrl, subject }: { baseUrl: string; subject: string },
  ) {
    if (!account) return { success: true };
    const token = randomDigits(10);
    await this.otpService.hashAndSaveOtp(
      { email: account.email, code: token, type: OtpTypeEnum.FORGET_PASSWORD },
      RESET_MINUTES,
    );
    const link = `${baseUrl}/auth/reset-password?data=${base64Encode(
      JSON.stringify({ token, email: account.email }),
    )}`;
    await this.emailQueue
      .add('send-email', {
        email: account.email,
        subject,
        template: resetPasswordTemplate(account.name ?? '', link),
      })
      .catch((error: unknown) =>
        this.logger.error(`Could not queue the reset email: ${String(error)}`),
      );
    return { success: true, ...(this.showCodes ? { token, link } : {}) };
  }

  /**
   * Sets the new password from a reset link. findAccountId gives the
   * account id for the email, or null. The link is checked before the
   * password, used once, and kept if the password is refused. Every
   * session is ended afterwards.
   */
  async reset(
    {
      email,
      token,
      password,
    }: { email: string; token: string; password: string },
    findAccountId: (email: string) => Promise<string | null>,
  ) {
    const address = email.trim().toLowerCase();
    const code = { email: address, type: OtpTypeEnum.FORGET_PASSWORD };
    let accountId: string | null;
    try {
      // Checked but kept, so the link still works if the password is refused.
      await this.otpService.verifyHashedOtp({ ...code, code: token }, true, {
        consume: false,
      });
      accountId = await findAccountId(address);
    } catch (error) {
      this.logger.warn((error as Error).message);
      throw new UnauthorizedException(INVALID_RESET_LINK);
    }
    if (!accountId) throw new UnauthorizedException(INVALID_RESET_LINK);

    // Only after the link checks out, so this cannot be used to guess passwords.
    if (await this.authService.isCurrentPassword(accountId, password)) {
      throw new BadRequestException(REUSED_PASSWORD);
    }
    if (!(await this.otpService.consumeOtp(code))) {
      throw new UnauthorizedException(INVALID_RESET_LINK);
    }

    await this.authService.changePassword(accountId, password);
    // End every session started with the old password.
    await this.cacheService
      .delete(accountId)
      .catch((error: unknown) =>
        this.logger.error(`Could not end sessions: ${String(error)}`),
      );
    return { success: true };
  }
}
