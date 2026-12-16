import { Controller, Get, Inject } from '@nestjs/common';
import { chordNoteNames } from '@chordnori/music-engine';
import { PrismaService } from './prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    let db: string;
    try {
      const rows = await this.prisma.$queryRaw<{ server_version: string }[]>`SHOW server_version`;
      db = rows[0]?.server_version ?? 'unknown';
    } catch {
      db = 'unavailable';
    }
    return { status: 'ok', db, engine: chordNoteNames('C') };
  }
}
