import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAttendanceApp } from './server/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const { app, hydrateFromSupabase } = createAttendanceApp({ serverless: false });

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Record Secure server listening on http://localhost:${PORT}`);
    // Hydrate from Supabase after binding port 3000 so startup/pre-warming never blocks.
    void hydrateFromSupabase();
  });

  server.on('error', (err) => {
    console.error('Record Secure HTTP server error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Record Secure server:', err);
  process.exit(1);
});
