import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ChangeAdminPasswordDto } from 'src/admin/dto/settings.dto';
import { UserPageDto } from 'src/notification/dto/user-notification.dto';
import { TransactionStatusEnum } from 'src/transaction/enum/transaction.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Settings > Personal Information > Save changes. Send only what changed. */
export class UpdateMyProfileDto {
  @ApiPropertyOptional({ example: 'John' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your first name' })
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your last name' })
  @MaxLength(50)
  lastName?: string;

  @ApiPropertyOptional({
    example: '+2349085678333',
    description:
      'With the country code from the flag picker (digits, spaces and an optional leading +)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9 ]{7,20}$/, { message: 'Enter a valid phone number' })
  phoneNumber?: string;

  @ApiPropertyOptional({
    example:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/avatar.jpg',
    nullable: true,
    description:
      'fileUrl from POST /files/uploads (the pencil on the photo). A signed avatar link sent back is saved as its plain link. null removes the photo.',
  })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  avatarUrl?: string | null;
}

/** Settings > Password & Security > Save (same rules as admins). */
export class ChangeMyPasswordDto extends ChangeAdminPasswordDto {}

/** Transaction History: Search and Filter. */
export class UserTransactionFilterDto extends UserPageDto {
  @ApiPropertyOptional({
    example: 'TXN-0024',
    description:
      'Transaction ID, payment or booking reference, brand name, or a board name (part of it, any case)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: TransactionStatusEnum,
    description:
      'PAID or PENDING. Failed attempts (declined, abandoned or replaced by a newer link) are left out unless status is FAILED.',
  })
  @IsOptional()
  @IsEnum(TransactionStatusEnum)
  status?: TransactionStatusEnum;

  @ApiPropertyOptional({
    example: '2026-02-01',
    description: 'On or after this Lagos day (paid date, else created)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-02-28',
    description: 'On or before this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
