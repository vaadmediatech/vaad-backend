import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class RequestMediaPlanDTO {
  @ApiProperty({ example: 'Ada Obi' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'ada@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({ example: '+2348012345678' })
  @IsString()
  @IsOptional()
  phoneNumber: string;

  @ApiPropertyOptional({ example: 'Obi Foods' })
  @IsString()
  @IsOptional()
  companyName: string;

  @ApiPropertyOptional({ example: 'Lagos' })
  @IsString()
  @IsOptional()
  location: string;

  @ApiPropertyOptional({ example: 2500000, description: 'In naira' })
  @IsNumber()
  @IsOptional()
  budget: number;

  @ApiPropertyOptional({ example: 'Weekdays, 10am - 12pm' })
  @IsString()
  @IsOptional()
  preferredTimeToCall: string;

  @ApiPropertyOptional({ example: 'LED billboards on Lekki-Epe Expressway' })
  @IsString()
  @IsOptional()
  interest: string;
}
