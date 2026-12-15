import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString, Matches, MaxLength, Max, Min } from 'class-validator';

export class CreateMovementDto {
  @ApiPropertyOptional({ example: 'LOT-2612-4821', description: 'QR lot code. Leave empty to generate one.' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{3,30}$/, { message: 'lotCode may only contain letters, numbers and dashes (3–30 characters)' })
  lotCode?: string;

  @ApiProperty({ enum: ['in', 'out'] })
  @IsIn(['in', 'out'])
  direction!: 'in' | 'out';

  @ApiProperty({ example: 'onion' })
  @IsString()
  @MaxLength(20)
  commodityId!: string;

  @ApiProperty({ example: 120.5, description: 'Quantity in tonnes' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100000)
  qtyT!: number;

  @ApiPropertyOptional({ example: 'Pabna farmer cluster #12' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  party?: string;
}
