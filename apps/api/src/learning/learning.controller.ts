import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserGuard } from '../auth/guards.js';
import type { HttpRequest } from '../common/http.js';
import { LearningService } from './learning.service.js';

@ApiTags('learning')
@ApiBearerAuth()
@UseGuards(UserGuard)
@Controller()
export class LearningController {
  constructor(@Inject(LearningService) private readonly learning: LearningService) {}

  @Post('attempts')
  @HttpCode(200)
  @ApiOperation({ summary: '서버 채점 + 진도·복습 갱신 (멱등)' })
  attempt(@Req() req: HttpRequest) {
    return this.learning.submit(req.user!.id, req.body);
  }

  @Get('attempts')
  @ApiOperation({ summary: '최근 시도' })
  attempts(@Req() req: HttpRequest, @Query('limit') limit?: string) {
    return this.learning.attempts(req.user!.id, limit);
  }

  @Get('progress')
  @ApiOperation({ summary: '버전별 진도' })
  progress(@Req() req: HttpRequest) {
    return this.learning.progress(req.user!.id);
  }

  @Put('progress/:versionId')
  @ApiOperation({ summary: '시청 시작 기록 (완료는 채점으로만)' })
  markProgress(@Req() req: HttpRequest, @Param('versionId') versionId: string) {
    return this.learning.markProgress(req.user!.id, versionId, req.body);
  }

  @Get('reviews')
  @ApiOperation({ summary: '복습 항목 (dueBefore 이전 예정만 또는 전체)' })
  reviews(@Req() req: HttpRequest, @Query() query: Record<string, unknown>) {
    return this.learning.reviews(req.user!.id, query);
  }

  @Post('reviews/:conceptId/attempts')
  @HttpCode(200)
  @ApiOperation({ summary: '복습 채점 (일반 채점과 같은 트랜잭션)' })
  reviewAttempt(@Req() req: HttpRequest, @Param('conceptId') conceptId: string) {
    return this.learning.submit(req.user!.id, req.body, conceptId);
  }

  @Get('me')
  @ApiOperation({ summary: '내 정보와 학습 통계' })
  me(@Req() req: HttpRequest) {
    return this.learning.me(req.user!.id);
  }
}
