import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SearchFoodsDto } from '../dto/search-foods.dto';
import { SemanticSearchDto } from '../dto/semantic-search.dto';
import { FoodsService } from '../services/foods.service';

@ApiTags('Nutrition')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt-access'))
@Controller('foods')
export class FoodsController {
  constructor(private readonly foodsService: FoodsService) {}

  @Get('search')
  @ApiOperation({ summary: 'Tra cứu thực phẩm (kcal/macro trên 100g)' })
  @ApiQuery({ type: SearchFoodsDto })
  @ApiResponse({ status: 200, description: 'Danh sách thực phẩm phù hợp.' })
  search(@Query() dto: SearchFoodsDto) {
    return this.foodsService.search(dto);
  }

  @Get('semantic-search')
  @ApiOperation({
    summary:
      'Tìm món bằng câu hỏi tự nhiên (vector, rớt về từ khóa khi AI lỗi)',
  })
  @ApiQuery({ type: SemanticSearchDto })
  @ApiResponse({ status: 200, description: 'Danh sách món phù hợp truy vấn.' })
  semanticSearch(@Query() dto: SemanticSearchDto) {
    return this.foodsService.semanticSearch(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết 1 món trong catalog' })
  @ApiResponse({ status: 200, description: 'Thông tin chi tiết món ăn.' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy món ăn.' })
  getById(@Param('id') id: string) {
    return this.foodsService.getById(id);
  }
}
