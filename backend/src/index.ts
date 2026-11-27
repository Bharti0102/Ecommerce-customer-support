import { PolicyService } from './ai/policy';
import { createApp } from './app';
import { env, isAiLive } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';

async function bootstrap() {
  PolicyService.loadChunks();
  await prisma.$connect();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, aiMode: isAiLive() ? 'gemini' : 'mock', env: env.NODE_ENV },
      'Backend server listening',
    );
  });

  const shutdown = async () => {
    logger.info('Shutting down backend server...');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  logger.error({ err: String(err) }, 'Failed to start backend server');
  process.exit(1);
});
