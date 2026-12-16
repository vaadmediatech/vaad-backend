import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { Otp } from '../models/otp.model';
import { hash, verifyHash } from '../../general/function/password.function';
import { EnvConfigEnum } from '../../config/env.enum';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    @InjectModel(Otp.name)
    private readonly otpModel: Model<Otp>,
    private readonly configService: ConfigService,
  ) {}

  async hashAndSaveOtp(
    { email, code, type }: Pick<Otp, 'email' | 'code' | 'type'>,
    expireInMin?: number,
    session?: ClientSession,
  ) {
    const [hashCode] = await Promise.all([
      hash(code),
      this.otpModel.deleteMany({ email }, { session }),
    ]);

    const payload: Partial<Otp> = {
      email,
      type,
      code: hashCode,
    };

    if (expireInMin) {
      const date = new Date();
      payload.expirationDate = new Date(date.getTime() + expireInMin * 60000);
    }

    return this.otpModel.create([payload], { session });
  }

  /**
   * Checks a code. A wrong or expired code deletes the email's codes. A right
   * one is deleted too, unless consume is false: then call consumeOtp once
   * the action has passed its other checks.
   */
  async verifyHashedOtp(
    { email, code, type }: Pick<Otp, 'email' | 'code' | 'type'>,
    canExpire = true,
    { consume = true }: { consume?: boolean } = {},
  ) {
    const foundCode = await this.otpModel
      .findOne({ email, type })
      .sort({ createdAt: -1 });

    if (!foundCode) {
      const error = new NotFoundException(`no OTP is associated with ${email}`);
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    if (canExpire) {
      const expiryTime = new Date(foundCode.expirationDate).getTime();
      const currentTime = new Date().getTime();

      if (currentTime > expiryTime) {
        await this.otpModel.deleteMany({ email });
        const error = new BadRequestException(
          'OTP has expired, please generate a new one',
        );
        this.logger.error(
          error instanceof Error ? error.message : String(error),
          error instanceof Error ? error.stack : undefined,
        );
        throw error;
      }
    }
    const isValid = await verifyHash(foundCode.code, code);
    if (!isValid) {
      await this.otpModel.deleteMany({ email });
      const error = new BadRequestException(
        'invalid OTP, please generate a new one',
      );
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
    if (consume) await this.otpModel.deleteMany({ email });
    return isValid;
  }

  /** Uses up a checked code. False if it was already used (two requests at once). */
  async consumeOtp({ email, type }: Pick<Otp, 'email' | 'type'>) {
    const { deletedCount } = await this.otpModel.deleteMany({ email, type });
    return deletedCount > 0;
  }

  voidForProductionEnv(value: any) {
    this.logger.debug({
      environment: this.configService.getOrThrow(EnvConfigEnum.NODE_ENV),
    });
    const code =
      this.configService.getOrThrow(EnvConfigEnum.NODE_ENV) === 'production'
        ? undefined
        : value;

    return code;
  }
}
