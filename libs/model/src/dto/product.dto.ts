import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Transform, TransformFnParams } from 'class-transformer';

const rawValue = ({ obj, key, value }: TransformFnParams) =>
  obj && key in obj ? obj[key] : value;

const parseJsonArray = (params: TransformFnParams) => {
  const value = rawValue(params);
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [value];
      } catch {
        return [value];
      }
    }
    return trimmed
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return value;
};

const parseBoolean = (params: TransformFnParams) => {
  const value = rawValue(params);
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return value;
};

const parseNumber = (params: TransformFnParams) => {
  const value = rawValue(params);
  if (typeof value === 'string' && value.trim() !== '') {
    const num = Number(value);
    return isNaN(num) ? value : num;
  }
  return value;
};

export class AddProductDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @Transform(parseNumber)
  @IsNumber()
  @Min(0)
  price!: number;

  @IsString()
  @IsNotEmpty()
  dimensions!: string;

  @IsString()
  @IsOptional()
  material?: string;

  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @Transform(parseNumber)
  @IsNumber()
  @Min(0)
  stock!: number;

  @IsString()
  @IsNotEmpty()
  category!: string;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Transform(parseNumber)
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @Transform(parseNumber)
  @IsNumber()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsString()
  dimensions?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @Transform(parseBoolean)
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  material?: string;

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  imagesToDelete?: string[];

  @IsOptional()
  @IsIn(['replace', 'add'])
  imageAction?: 'replace' | 'add';
}

export { parseBoolean, parseJsonArray, parseNumber };
