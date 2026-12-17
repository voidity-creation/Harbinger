import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUrl, Length, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);

export class SimulateShockDto {
  @ApiProperty({ example: 'sugar' })
  @IsString()
  @Length(1, 20)
  commodityId!: string;

  @ApiPropertyOptional({ example: 'Brazil', description: 'Only this country stops exporting. Leave out = all import sources.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  country?: string;

  @ApiPropertyOptional({ example: 100, default: 100, description: '% of those contracted imports that will not arrive' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  pipelineLostPct?: number;

  @ApiPropertyOptional({ default: true, description: 'false = only show the result, store no alerts' })
  @IsOptional()
  @IsBoolean()
  saveAlerts?: boolean;
}

export class CheckHeadlineDto {
  @ApiProperty({ example: 'Brazil halts raw sugar exports with immediate effect' })
  @Transform(trim)
  @IsString()
  @Length(5, 400)
  headline!: string;

  @ApiPropertyOptional({ example: 'The Daily Star' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiPropertyOptional({ example: 'https://www.thedailystar.net/...' })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(400)
  url?: string;
}

export class ConfirmEventDto {
  @ApiProperty({ enum: ['export_ban', 'export_restriction', 'duty_hike', 'none'], example: 'export_ban' })
  @IsIn(['export_ban', 'export_restriction', 'duty_hike', 'none'])
  eventType!: 'export_ban' | 'export_restriction' | 'duty_hike' | 'none';

  @ApiPropertyOptional({ example: 'sugar' })
  @IsOptional()
  @IsString()
  @Length(1, 20)
  commodityId?: string;

  @ApiPropertyOptional({ example: 'Brazil' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  country?: string;
}
