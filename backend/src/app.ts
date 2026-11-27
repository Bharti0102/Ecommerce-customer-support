import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import yaml from 'js-yaml';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env, isAiLive } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth.routes';
import chatRoutes from './routes/chat.routes';
import escalationsRoutes from './routes/escalations.routes';
import ordersRoutes from './routes/orders.routes';
import refundsRoutes from './routes/refunds.routes';
import ticketsRoutes from './routes/tickets.routes';
import usersRoutes from './routes/users.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({
        userId: (req as express.Request).user?.id,
      }),
      serializers: {
        req: (req) => ({ method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 5000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' },
      });
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 2000 : 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts' },
      });
    },
  });

  app.use('/api', globalLimiter);

  app.get('/api/health', async (_req, res) => {
    let db: 'connected' | 'disconnected' = 'disconnected';
    try {
      await prisma.$queryRaw`SELECT 1`;
      db = 'connected';
    } catch {
      db = 'disconnected';
    }
    res.status(db === 'connected' ? 200 : 503).json({
      status: db === 'connected' ? 'ok' : 'degraded',
      db,
      aiMode: isAiLive() ? 'gemini' : 'mock',
    });
  });

  // Swagger UI from openapi.yaml
  const openApiPath = [
    path.resolve(process.cwd(), 'openapi.yaml'),
    path.resolve(__dirname, '../openapi.yaml'),
  ].find((p) => fs.existsSync(p));

  if (openApiPath) {
    const spec = yaml.load(fs.readFileSync(openApiPath, 'utf8')) as Record<string, unknown>;
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));
  }

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/tickets', ticketsRoutes);
  app.use('/api/refunds', refundsRoutes);
  app.use('/api/escalations', escalationsRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/users', usersRoutes);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
  });

  app.use(errorHandler);

  return app;
}
