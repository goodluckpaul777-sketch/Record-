import type { Request, Response } from 'express';
import { createAttendanceApp } from './app.js';

const { app } = createAttendanceApp({ serverless: true });

export default function handler(req: Request, res: Response) {
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const search = qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '';
  const params = new URLSearchParams(search);
  const rewrittenPath = params.get('__path');

  if (rewrittenPath !== null) {
    params.delete('__path');
    const cleanedPath = rewrittenPath.replace(/^\/+/, '');
    const restQuery = params.toString();
    req.url = `/api/${cleanedPath}${restQuery ? `?${restQuery}` : ''}`;
  } else if (pathname === '/api' || pathname === '/api/index' || pathname === '/api/index.js') {
    const matched = req.headers['x-vercel-original-path'];
    if (typeof matched === 'string' && matched.startsWith('/api/')) {
      req.url = `${matched}${search ? `?${search}` : ''}`;
    }
  }

  return app(req, res);
}
