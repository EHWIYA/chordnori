import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../auth/guards.js';
import type { HttpRequest } from '../common/http.js';
import { AdminService } from './admin.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('admin/lessons')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get()
  @ApiOperation({ summary: '초안·배포 버전 목록' })
  list() {
    return this.admin.list();
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: '강의 생성 + 규칙 기반 초안' })
  create(@Req() req: HttpRequest) {
    return this.admin.create(req.user!.id, req.body);
  }

  @Get(':id')
  @ApiOperation({ summary: '초안·검수·버전 상세' })
  get(@Param('id') id: string) {
    return this.admin.get(id);
  }

  @Put(':id/draft')
  @ApiOperation({ summary: '초안 저장 (expectedRevision, 수정 시 검수 무효)' })
  saveDraft(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.admin.saveDraft(req.user!.id, id, req.body);
  }

  @Post(':id/generate')
  @HttpCode(200)
  @ApiOperation({ summary: '입력으로 초안 다시 생성' })
  generate(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.admin.regenerate(req.user!.id, id, req.body);
  }

  @Post(':id/review')
  @HttpCode(200)
  @ApiOperation({ summary: '4개 검수 기록' })
  review(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.admin.review(req.user!.id, id, req.body);
  }

  @Post(':id/publish')
  @HttpCode(201)
  @ApiOperation({ summary: '불변 버전 배포' })
  publish(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.admin.publish(req.user!.id, id, req.body);
  }

  @Get(':id/versions')
  @ApiOperation({ summary: '배포 이력·checksum' })
  versions(@Param('id') id: string) {
    return this.admin.versions(id);
  }
}
