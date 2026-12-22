import { Controller, Get, Header } from '@nestjs/common';

/**
 * Liveness for the keep-alive monitor and Render health check (W14). It
 * deliberately touches neither the database nor object storage, so a ping
 * every few minutes costs nothing and reveals nothing.
 */
@Controller('health')
export class HealthController {
  @Get()
  @Header('Cache-Control', 'no-store')
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
