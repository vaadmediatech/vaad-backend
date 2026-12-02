import {
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateMediaPartnerIdDto {
  @IsString()
  @Matches(/\S/, { message: 'code must not be blank' })
  @MaxLength(64)
  code!: string;

  @IsOptional()
  @IsMongoId()
  mediaPartnerId?: string | null;
}
