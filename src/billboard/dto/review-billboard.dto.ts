import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { BoardReviewDecisionEnum } from '../enum/billboard.enum';

/** The Review board dialog: one ticked option and the Note box. */
export class ReviewBillboardDto {
  @ApiProperty({
    enum: BoardReviewDecisionEnum,
    description:
      'APPROVE (Approve & publish), REQUEST_CHANGES (Request changes) or CANCEL (Cancel board request).',
  })
  @IsEnum(BoardReviewDecisionEnum)
  decision!: BoardReviewDecisionEnum;

  @ApiPropertyOptional({
    description:
      'The Note box, emailed to the media partner. Required with REQUEST_CHANGES; optional otherwise.',
    example: 'Please upload a daytime photo that shows the full structure.',
    maxLength: 1000,
  })
  @ValidateIf(
    (dto: ReviewBillboardDto) =>
      dto.decision === BoardReviewDecisionEnum.REQUEST_CHANGES ||
      dto.note !== undefined,
  )
  @IsString()
  @IsNotEmpty({ message: 'Add a note telling the partner what to change' })
  @MaxLength(1000)
  @IsOptional()
  note?: string;
}
