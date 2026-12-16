import { Injectable } from '@nestjs/common';

/** 현재 시각 공급자. 테스트는 app.get(Clock).now를 바꿔 끼운다. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
