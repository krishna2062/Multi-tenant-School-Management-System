import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { SERVER_PORT } from './server/config.ts';
import { ensureBootstrapped } from './server/db.ts';

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(SERVER_PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${SERVER_PORT}`);
    // Warm up database connection and seed defaults in the background so startup/pre-warming never blocks or crashes on transient DB timeouts.
    void ensureBootstrapped().catch((err) => {
      console.warn(
        '[DB Warmup deferred]',
        err instanceof Error ? err.message : err,
      );
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
