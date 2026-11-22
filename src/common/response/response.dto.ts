import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiResponseDto<T = unknown> {
  @ApiProperty({ example: true, description: 'Cho biết request thành công.' })
  success!: boolean;

  @ApiProperty({ example: 200, description: 'HTTP status code.' })
  statusCode!: number;

  @ApiProperty({ example: 'Request completed successfully.' })
  message!: string;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'Payload trả về của endpoint.',
  })
  data!: T | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'Thông tin lỗi nếu response có lỗi chi tiết.',
  })
  errors?: unknown;
}
