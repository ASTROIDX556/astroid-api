import { Controller, Get, HttpException, HttpStatus, Optional, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { StellarHealthIndicator, StellarHealthReport } from './indicators/stellar.health';
import {
  DatabaseMigrationHealthIndicator,
  MigrationHealthReport,
} from './indicators/database-migration.health';
import { PrismaHealthIndicator } from './indicators/prisma.health';
import { RedisHealthIndicator } from './indicators/redis.health';
import { QueueHealthIndicator } from './indicators/queue.health';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { Public } from '../../common/decorators/public.decorator';
import { SkipPublicRateLimit } from '../../common/decorators/skip-public-rate-limit.decorator';

interface ShutdownCoordinator {
  isShuttingDown: boolean;
}

@ApiTags('health')
@Controller('health')
@Public()
@SkipPublicRateLimit()
export class HealthController {
  constructor(
    private readonly dbHealth: PrismaHealthIndicator,
    private readonly redisHealth: RedisHealthIndicator,
    private readonly stellarHealthIndicator: StellarHealthIndicator,
    private readonly databaseMigrationIndicator: DatabaseMigrationHealthIndicator,
    private readonly queueHealth: QueueHealthIndicator,
    @Optional() private readonly shutdown?: ShutdownCoordinator,
  ) {}

  /** Kubernetes liveness probe — always 200 while the process is running. */
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  live(@Req() req: Request, @Res() res: Response): void {
    const requestId = (req.headers['x-request-id'] as string) ?? 'unknown';
    res.status(200).json({
      success: true,
      data: {
        status: 'up',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      },
      meta: {},
      requestId,
    });
  }

  /** Kubernetes readiness probe — 503 if any dependency is down or shutting down. */
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe' })
  async ready(@Req() req: Request, @Res() res: Response): Promise<void> {
    const requestId = (req.headers['x-request-id'] as string) ?? 'unknown';

    if (this.shutdown?.isShuttingDown) {
      res.status(503).json({
        success: false,
        data: {
          status: 'down',
          reason: 'shutting_down',
          timestamp: new Date().toISOString(),
          services: {
            database: { status: 'down', error: 'unavailable' },
            cache: { status: 'down', error: 'unavailable' },
            queue: { status: 'down', error: 'unavailable' },
            soroban: { status: 'down', error: 'unavailable' },
          },
        },
        meta: {},
        requestId,
      });
      return;
    }

    const [dbResult, redisResult, queueResult, sorobanResult] = await Promise.allSettled([
      this.dbHealth.check('database'),
      this.redisHealth.checkHealth(),
      this.queueHealth.checkHealth(),
      this.stellarHealthIndicator.checkSorobanRpcReadiness?.() ?? Promise.resolve({ status: 'up' as const, latencyMs: 0, timestamp: new Date().toISOString() }),
    ]);

    const db = dbResult.status === 'fulfilled' ? dbResult.value?.database ?? { status: 'up', latencyMs: 0, timestamp: new Date().toISOString() } : { status: 'down', error: 'check failed' };
    const cache = redisResult.status === 'fulfilled' ? redisResult.value : { status: 'down', error: 'check failed' };
    const queue = queueResult.status === 'fulfilled' ? queueResult.value : { status: 'down', error: 'check failed', latencyMs: 0, timestamp: new Date().toISOString() };
    const soroban = sorobanResult.status === 'fulfilled' ? sorobanResult.value : { status: 'down', error: 'check failed', latencyMs: 0, timestamp: new Date().toISOString() };

    const allUp = [db, cache, queue, soroban].every((s) => (s as { status: string }).status === 'up');
    const statusCode = allUp ? 200 : 503;

    res.status(statusCode).json({
      success: allUp,
      data: {
        status: allUp ? 'up' : 'down',
        timestamp: new Date().toISOString(),
        checks: [
          { name: 'database', status: (db as { status: string }).status, latencyMs: (db as { latencyMs?: number }).latencyMs ?? 0 },
          { name: 'cache', status: (cache as { status: string }).status, latencyMs: (cache as { latencyMs?: number }).latencyMs ?? 0 },
          { name: 'queue', status: (queue as { status: string }).status, latencyMs: (queue as { latencyMs?: number }).latencyMs ?? 0 },
          { name: 'soroban', status: (soroban as { status: string }).status, latencyMs: (soroban as { latencyMs?: number }).latencyMs ?? 0 },
        ],
        services: {
          database: db,
          cache,
          queue,
          sorobanRpc: soroban,
        },
      },
      meta: {},
      requestId,
    });
  }

  /** Returns liveness payload directly (for programmatic use). */
  @Get('liveness')
  @ApiOperation({ summary: 'Liveness payload' })
  getLiveness(): { status: string; timestamp: string; uptimeSeconds: number } {
    return {
      status: 'up',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  /** OpenAPI alias for /ready — describes the readiness contract in the spec. */
  @Get('readiness')
  @ApiOperation({ summary: 'Readiness probe (OpenAPI alias)' })
  async getReadiness(@Res() res: Response): Promise<void> {
    return this.ready({ headers: {} } as Request, res);
  }

  @Get('stellar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.DEVELOPER, UserRole.AUDITOR)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Stellar health check' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 503 })
  async getStellar(@Res() res: Response): Promise<void> {
    try {
      const report = await this.stellarHealthIndicator.checkHealth();
      res.status(200).json(report);
    } catch (err) {
      res.status(503).json({ status: 'down', error: (err as Error).message });
    }
  }

  @Get('database')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.DEVELOPER, UserRole.AUDITOR)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Database migration health check' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 503 })
  async getDatabase(@Res() res: Response): Promise<void> {
    try {
      const terminus = await this.dbHealth.check('database');
      const data = terminus?.database ?? { status: 'up', latencyMs: 0, timestamp: new Date().toISOString() };
      const statusCode = (data as { status: string }).status === 'up' ? 200 : 503;
      res.status(statusCode).json(data);
    } catch (err) {
      res.status(503).json({ status: 'down', error: (err as Error).message });
    }
  }

  @Get('redis')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.DEVELOPER, UserRole.AUDITOR)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Redis health check' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 503 })
  async getRedis(@Res() res: Response): Promise<void> {
    try {
      const report = await this.redisHealth.checkHealth();
      const statusCode = report.status === 'up' ? 200 : 503;
      res.status(statusCode).json(report);
    } catch (err) {
      res.status(503).json({ status: 'down', error: (err as Error).message });
    }
  }

  /** Legacy endpoint kept for backwards compatibility. */
  @Get('check')
  @ApiOperation({ summary: 'Legacy health check' })
  async check(@Res() res: Response): Promise<void> {
    return this.ready({ headers: {} } as Request, res);
  }

  /** @deprecated use checkStellarHealth */
  async checkStellarHealth(): Promise<StellarHealthReport> {
    return this.stellarHealthIndicator.checkHealth();
  }

  /** @deprecated use getDatabase */
  async checkDatabaseMigrationHealth(): Promise<MigrationHealthReport> {
    const report = await this.databaseMigrationIndicator.checkHealth();
    if (report.status === 'down' || report.status === 'degraded') {
      throw new HttpException(
        {
          statusCode: 503,
          message:
            report.status === 'down'
              ? 'Database unreachable during migration health check'
              : `${report.pendingMigrations} pending migration(s) detected`,
          report,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return report;
  }
}
