import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { LEGAL_VERSION, MEDICAL_DISCLAIMER } from '../constants/legal.constants';

@Controller('legal')
@ApiTags('Legal')
export class LegalController {
  @Get()
  @ApiOperation({ summary: 'Lấy phiên bản điều khoản và thông tin pháp lý' })
  @ApiResponse({
    status: 200,
    description: 'Điều khoản, quyền riêng tư và lưu ý y tế.',
  })
  documents() {
    return {
      version: LEGAL_VERSION,
      medical_disclaimer: MEDICAL_DISCLAIMER,
      terms:
        'Sử dụng ứng dụng tự nguyện. Số liệu do người dùng nhập và AI ước tính có thể sai; hãy kiểm tra trước khi áp dụng. Khi có triệu chứng hoặc bệnh lý, cần tư vấn chuyên môn.',
      privacy:
        'Ứng dụng lưu thông tin tài khoản, hồ sơ sức khỏe, nhật ký ăn/uống/tập và lịch sử đồng ý để cung cấp các tính năng đã chọn. Ảnh và nội dung gửi cho AI được xử lý bởi nhà cung cấp AI cấu hình trên hệ thống. Không nhập dữ liệu không cần thiết. Có thể xóa tài khoản qua DELETE /users/me.',
    };
  }
}
