import type { ReferralService } from 'src/pricing/service/referral.service';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { AuthService } from '@app/util';
import { OtpService } from '@app/util/otp/services/otp.service';
import { UsersService } from 'src/users/service/users.service';
import { UserTemplateService } from '../service/user-template.service';
import { PasswordResetService } from '../service/password-reset.service';
import { AuthController } from './user-auth.controller';

/** Sign-up with every dependency faked; NODE_ENV decides what comes back. */
function signUpIn(nodeEnv: string) {
  const emails: { subject: string; template: string }[] = [];
  const profile = {
    _id: '6b0d5cf101f96dedc4985bdd',
    email: 'ada@example.com',
    fullName: 'Ada Obi',
  };
  const users = {
    UserModel: {
      startSession: () =>
        Promise.resolve({
          withTransaction: <T>(work: () => Promise<T>) => work(),
          endSession: () => Promise.resolve(),
        }),
    },
    createUser: () => Promise.resolve(profile),
  } as unknown as UsersService;
  const config = {
    getOrThrow: () => 'https://vaad.example',
    get: (key: string) => (key === 'NODE_ENV' ? nodeEnv : undefined),
  } as unknown as ConfigService;
  const controller = new AuthController(
    { signUp: () => Promise.resolve() } as unknown as AuthService,
    users,
    { hashAndSaveOtp: () => Promise.resolve() } as unknown as OtpService,
    config,
    {} as UserTemplateService,
    {
      add: (_name: string, data: { subject: string; template: string }) => {
        emails.push(data);
        return Promise.resolve();
      },
    } as unknown as Queue,
    {} as PasswordResetService,
    {
      referrerOf: () => Promise.resolve(undefined),
    } as unknown as ReferralService,
  );
  const result = controller.userSignUp({
    fullName: 'Ada Obi',
    email: 'ada@example.com',
    password: 'Password123!',
    phoneNumber: '+2348012345678',
    termsAndCondition: true,
  } as never);
  return { result, emails };
}

describe('Customer sign-up verify token', () => {
  it('in production: only the profile comes back; the link goes by email', async () => {
    const { result, emails } = signUpIn('production');
    const body = await result;
    expect(Object.keys(body)).toEqual(['profile']);
    expect(emails).toHaveLength(1);
    expect(emails[0].subject).toBe('Verify your VAAD email');
    expect(emails[0].template).toContain(
      'https://vaad.example/auth/verify-email?data=',
    );
  });

  it('outside production: token and link come back too, for testing', async () => {
    const body = (await signUpIn('development').result) as {
      token?: string;
      link?: string;
    };
    expect(body.token).toEqual(expect.any(String));
    expect(body.link).toContain('https://vaad.example/auth/verify-email?data=');
  });
});
