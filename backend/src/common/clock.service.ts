import { Injectable } from '@nestjs/common';

export interface Clock {
  now(): Date;
}

@Injectable()
export class ClockService implements Clock {
  private clock: Clock = { now: () => new Date() };

  setClock(clock: Clock) {
    this.clock = clock;
  }

  now(): Date {
    return this.clock.now();
  }
}
