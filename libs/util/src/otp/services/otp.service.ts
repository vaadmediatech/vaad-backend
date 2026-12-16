import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { ClientSession, Model, Types } from 'mongoose';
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

  /**
   * Issues a reset token for one account: 32 random bytes (base64url). Only
   * its SHA-256 is stored, with the email and audience it belongs to, so
   * the token alone identifies the account. Older tokens for the same
   * email and audience stop working.
   */
  async issueLookupToken(
    {
      email,
      type,
      audience,
    }: Pick<Otp, 'email' | 'type'> & { audience: string },
    expireInMin: number,
  ) {
    const token = randomBytes(32).toString('base64url');
    const lookup = OtpService.lookupOf(token);
    const address = email.trim().toLowerCase();
    await this.otpModel.deleteMany({ email: address, type, audience });
    await this.otpModel.create({
      email: address,
      type,
      audience,
      code: lookup,
      lookup,
      expirationDate: new Date(Date.now() + expireInMin * 60000),
    });
    return token;
  }

  /**
   * The live record for a token, or null if it is unknown, for another
   * audience, used or expired (an expired one is deleted).
   */
  async findLookupToken({
    token,
    type,
    audience,
  }: {
    token: string;
    type: Otp['type'];
    audience: string;
  }) {
    if (!token) return null;
    const found = await this.otpModel
      .findOne({ lookup: OtpService.lookupOf(token), type, audience })
      .lean<Otp & { _id: Types.ObjectId }>()
      .exec();
    if (!found) return null;
    if (!found.expirationDate || found.expirationDate.getTime() < Date.now()) {
      await this.otpModel.deleteOne({ _id: found._id }).exec();
      return null;
    }
    return found;
  }

  /** Uses up a token. False if it was already used (two requests at once). */
  async consumeLookupToken(id: Types.ObjectId) {
    const { deletedCount } = await this.otpModel.deleteOne({ _id: id }).exec();
    return deletedCount > 0;
  }

  static lookupOf(token: string) {
    return createHash('sha256').update(token, 'utf8').digest('hex');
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
