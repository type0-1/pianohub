import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import extractAudioRoute from './routes/extract-audio.js';

export async function buildServer() {
  const app = Fastify({ logger: true });

  const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';

  await app.register(helmet);
  await app.register(cors, { origin: webOrigin });
  await app.register(rateLimit, { max: 20, timeWindow: '1 minute' });

  await app.register(extractAudioRoute);

  app.get('/health', async () => ({ status: 'ok' }));

  return app;
}

async function main() {
  const app = await buildServer();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen({ port, host: '0.0.0.0' });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
