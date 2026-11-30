import cors from 'cors';
import express from 'express';
import { createAuthModule } from './auth/index.js';
import { ApiError, errorHandler } from './shared/errors.js';

export function createApp({ connection, jwtSecret, jwtExpiresIn, clientOrigins = [] }) {
  const app = express();
  const auth = createAuthModule({ connection, jwtSecret, jwtExpiresIn });

  app.disable('x-powered-by');
  app.use(cors({ origin: clientOrigins.length ? clientOrigins : false }));
  app.use(express.json({ limit: '8mb' }));
  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`));
      next();
    });
  }

  app.get('/api/health', (_req, res) => res.json({ data: { status: 'ok' } }));
  app.use('/api/auth', auth.routers.auth);
  app.use('/api/users', auth.routers.users);

  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'This API route does not exist.')));
  app.use(errorHandler);

  return { app, auth };
}
