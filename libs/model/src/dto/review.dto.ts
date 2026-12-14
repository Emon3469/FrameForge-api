import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { parseJsonArray, parseNumber } from './product.dto';

export class CreateReviewDto {
  @Transform(parseNumber)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  comment?: string;
}

export class UpdateReviewDto {
  @IsOptional()
  @Transform(parseNumber)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  comment?: string;

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  imagesToDelete?: string[];

  @IsOptional()
  @IsIn(['replace', 'add'])
  imageAction?: 'replace' | 'add';
}
