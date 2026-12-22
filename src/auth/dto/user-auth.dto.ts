import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  MaxLength,
} from 'class-validator';

export class UserSingUpDto {
  @ApiProperty({
    example: 'John Doe',
    description: 'The full name of the user',
  })
  @IsString()
  fullName: string;

  @ApiProperty({
    example: 'john.doe@example.com',
    description: 'The email address of the user',
  })
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'A strong password for the user',
  })
  @IsStrongPassword()
  password: string;

  @ApiProperty({
    example: '+1234567890',
    description: 'The phone number of the user',
  })
  @IsNotEmpty()
  @IsString()
  phoneNumber: string;

  @ApiProperty({
    example: true,
    description: 'Whether the user accepts terms and conditions',
  })
  @IsNotEmpty()
  @IsBoolean()
  termsAndCondition: boolean;

  @ApiPropertyOptional({
    example: 'K7QX2MPA',
    description:
      "Optional: the referral code of the customer who invited them (GET /referrals/me), e.g. from a ?ref= link. That customer earns the referral reward when this one pays. 400 if the code doesn't exist.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  referralCode?: string;
}

export class ForgetPasswordDto extends PickType(UserSingUpDto, [
  'email',
] as const) {}

export class ResetPasswordDto extends PickType(UserSingUpDto, [
  'password',
] as const) {}

export class GenerateTokenDto extends PickType(UserSingUpDto, [
  'email',
] as const) {
  @ApiProperty({
    example: '123456',
    description: 'The OTP token sent to the user email',
  })
  @IsNotEmpty()
  @IsString()
  token: string;
}

export class LoginDto {
  @ApiProperty({
    example: 'john.doe@example.com',
    description: 'The email address of the user',
  })
  @IsString()
  email: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'A strong password for the user',
  })
  @IsString()
  password: string;
}

/** Media partner Get Started: name, email, password and terms. */
export class MediaPartnerSingUpDto {
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ example: 'john@skylinemedia.com' })
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'Password123!',
    description:
      'At least 8 characters with upper and lower case, a number and a symbol. Check Confirm Password on the page.',
  })
  @IsStrongPassword()
  password: string;

  @ApiProperty({
    example: true,
    description: 'The terms checkbox; must be true',
  })
  @Equals(true, {
    message: 'Agree to the Terms and Conditions and Privacy Policy',
  })
  termsAndConditions: boolean;
}

export class RefreshTokenDto {
  @ApiProperty({
    example: '<refreshToken from login>',
    description: 'The JWT token containing user information',
  })
  @IsNotEmpty()
  @IsString()
  refreshToken: string;
}

/** Reset password from the email link: its token, plus the new password. */
export class ResetPasswordWithTokenDto extends ResetPasswordDto {
  @ApiProperty({
    example: 'q3Xr9mJb2kVd7sQwYt1LzN8cH5pE0aUfGiRoKy4xBvM',
    description:
      'The token from the reset link (decode its data parameter: { token })',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  token: string;
}

/** Admin: create another admin (fullName, email and a starting password). */
export class CreateAdminDto extends PickType(UserSingUpDto, [
  'fullName',
  'email',
  'password',
] as const) {}
