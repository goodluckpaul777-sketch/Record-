import type { Request, Response } from 'express';
import { createAttendanceApp } from '../server/app';

const { app } = createAttendanceApp({ serverless: true });

export default function handler(req: Request, res: Response) {
  return app(req, res);
}
