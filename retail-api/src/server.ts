import { retail } from './transactions.js';
import express, { type Request, type Response } from 'express';

import {
  connectDatabase,
  disconnectDatabase,
  isDatabaseHealthy,
} from './database.js';

const application = express();
const port = Number(process.env.PORT ?? 3000);

application.disable('x-powered-by');
application.use(express.json());
application.use(retail);

async function checkHealth(
  request: Request,
  response: Response
): Promise<void> {
  const databaseHealthy = await isDatabaseHealthy();

  const statusCode = databaseHealthy ? 200 : 503;

  response.status(statusCode).json({
    service: 'StorefrontInc',
    status: databaseHealthy ? 'healthy' : 'unhealthy',
    database: databaseHealthy ? 'connected' : 'unavailable',
    timestamp: new Date().toISOString(),
  });
}

application.get('/health', checkHealth);

async function startServer(): Promise<void> {
  await connectDatabase();

  const server = application.listen(port, function () {
    console.log(`StorefrontInc listening on port ${port}`);
  });

  async function shutdown(): Promise<void> {
    console.log('Shutting down StorefrontInc.');

    server.close(async function () {
      await disconnectDatabase();
      process.exit(0);
    });
  }

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch(function (error: Error) {
  console.error('StorefrontInc startup failed:', error.message);
  process.exit(1);
});