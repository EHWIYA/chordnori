import { Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HttpRequest, HttpResponse } from '../common/http.js';
import { LimitsService } from '../common/limits.service.js';
import { ContentService } from './content.service.js';

@ApiTags('content')
@Controller()
export class ContentController {
  constructor(
    @Inject(ContentService) private readonly content: ContentService,
    @Inject(LimitsService) private readonly limits: LimitsService,
  ) {}

  @Get('chapters')
  @ApiOperation({ summary: '챕터·개념·최신 배포 강의 요약' })
  chapters() {
    return this.content.chapters();
  }

  @Get('lessons/:id')
  @ApiOperation({ summary: '강의 최신 배포 메타데이터' })
  lesson(@Param('id') id: string) {
    return this.content.lesson(id);
  }

  @Get('lessons/:id/versions/:version')
  @ApiOperation({ summary: '공개 장면 payload (정답 없음)' })
  version(@Param('id') id: string, @Param('version') version: string) {
    return this.content.versionPayload(id, Number(version));
  }

  @Get('lessons/:id/versions/:version/questions')
  @ApiOperation({ summary: '문제 목록 (정답 제외)' })
  questions(@Param('id') id: string, @Param('version') version: string) {
    return this.content.questions(id, Number(version));
  }

  @Post('guest/grade')
  @HttpCode(200)
  @ApiOperation({ summary: '게스트 채점 (저장 안 함)' })
  gradeGuest(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse) {
    this.limits.check('grade', req, res);
    return this.content.gradeGuest(req.body);
  }
}
