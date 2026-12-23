import { createAttendanceApp } from './app.js';

const { app } = createAttendanceApp({ serverless: true });

export default app;
