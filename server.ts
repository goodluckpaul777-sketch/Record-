import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type AttendanceStatus = 'present' | 'absent' | 'unmarked';

interface Student {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  joinedAt: string;
}

interface MemberPrivateDetails {
  weight: string;
  age: string;
  dateOfBirth: string;
}

interface AttendanceRecord {
  status: AttendanceStatus;
  timestamp: string | null;
  markedAt?: string | null;
  trainingDate?: string | null;
  codeDateTag?: string | null;
  note: string;
}

interface TrainingSession {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  instructor: string;
  locked: boolean;
  accessCode: string;
  requireAccessCode: boolean;
  meetUrl?: string | null;
  meetCode?: string | null;
  records: Record<string, AttendanceRecord>;
}

interface AttendanceState {
  schemaVersion?: number;
  programName: string;
  cohort: string;
  students: Student[];
  memberDetails?: Record<string, MemberPrivateDetails>;
  sessions: TrainingSession[];
  updatedAt: string;
}

const VALID_STATUSES: ReadonlySet<string> = new Set(['present', 'absent', 'unmarked']);
const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'attendance.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

interface AdminCredentials {
  salt: string;
  hash: string;
  updatedAt: string;
}

function hashPasscode(passcode: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash };
}

function verifyPasscode(passcode: string, creds: AdminCredentials): boolean {
  const { hash } = hashPasscode(passcode, creds.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(creds.hash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function loadAdminCreds(): AdminCredentials | null {
  // Configured environment passcode always overrides any claimed fallback hash
  const envPin = process.env.ADMIN_PASSCODE?.trim();
  if (envPin && envPin.length >= 4) {
    const { salt, hash } = hashPasscode(envPin);
    return { salt, hash, updatedAt: new Date().toISOString() };
  }
  try {
    if (fs.existsSync(ADMIN_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf-8')) as AdminCredentials;
      if (parsed.salt && parsed.hash) return parsed;
    }
  } catch (err) {
    console.warn('Could not read admin credentials file.', err);
  }
  return null;
}

function saveAdminCreds(creds: AdminCredentials): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${ADMIN_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(creds, null, 2), 'utf-8');
  fs.renameSync(tmpFile, ADMIN_FILE);
}

let adminCreds: AdminCredentials | null = loadAdminCreds();
const adminTokens = new Map<string, number>();

// Simple in-memory login rate limiter for Admin sign-in
interface AttemptRecord {
  count: number;
  resetAt: number;
}
const loginAttempts = new Map<string, AttemptRecord>();
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

function getClientKey(req: Request, scope: string): string {
  const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || 'local';
  return `${scope}:${ip}`;
}

function isRateLimited(key: string): boolean {
  const rec = loginAttempts.get(key);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) {
    loginAttempts.delete(key);
    return false;
  }
  return rec.count >= RATE_LIMIT_MAX;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  loginAttempts.delete(key);
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function isAdminAuthenticated(req: Request): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  const expiry = adminTokens.get(token);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: () => void): void {
  if (!adminCreds) {
    res.status(403).json({ error: 'Admin Portal is not set up yet. Open the Admin tab to create an admin passcode.' });
    return;
  }
  if (!isAdminAuthenticated(req)) {
    res.status(401).json({ error: 'Admin sign-in required for this action.' });
    return;
  }
  next();
}

function parseValidTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatDateOffset(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isoAtTime(daysOffset: number, hours: number, minutes: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function getTrainingDayPrefix(ymd: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    const weekday = dt.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
    return `${weekday}-${ymd.replace(/-/g, '')}`;
  }
  return `TRN-${formatYMD(new Date()).replace(/-/g, '')}`;
}

function generateAccessCode(trainingDate?: string): string {
  const prefix = getTrainingDayPrefix(trainingDate ?? formatYMD(new Date()));
  const pin = String(crypto.randomInt(1000, 10000));
  return `${prefix}-${pin}`;
}

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function codesMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(normalizeCode(provided));
  const b = Buffer.from(normalizeCode(expected));
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoForDateAtTime(ymd: string, hours: number, minutes: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hours, minutes, 0, 0);
  return dt.toISOString();
}

function getFridaysOfMonth(year: number, monthZeroIndexed: number): { weekNumber: number; title: string; date: string; monthLabel: string }[] {
  const monthDate = new Date(year, monthZeroIndexed, 1);
  const monthLabel = monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const fridays: { weekNumber: number; title: string; date: string; monthLabel: string }[] = [];
  const d = new Date(year, monthZeroIndexed, 1);
  let idx = 0;
  while (d.getMonth() === monthZeroIndexed) {
    if (d.getDay() === 5) {
      const ordinal = ORDINALS[idx] ?? `Week ${idx + 1}`;
      fridays.push({
        weekNumber: idx + 1,
        title: `${ordinal} Week — ${monthDate.toLocaleDateString('en-US', { month: 'long' })}`,
        date: formatYMD(d),
        monthLabel,
      });
      idx += 1;
    }
    d.setDate(d.getDate() + 1);
  }
  return fridays;
}

const DEFAULT_PHONES: Record<string, string> = {
  'stu-01': '+234 803 412 8810',
  'stu-02': '+234 805 628 4192',
  'stu-03': '+1 512 409 7318',
  'stu-04': '+44 7700 900412',
  'stu-05': '+234 809 331 5527',
  'stu-06': '+82 10 4829 3104',
  'stu-07': '+55 11 98214 6035',
  'stu-08': '+234 802 774 1986',
  'stu-09': '+46 70 612 4490',
  'stu-10': '+91 98204 51736',
};

const DEFAULT_PRIVATE_DETAILS: Record<string, MemberPrivateDetails> = {
  'stu-01': { weight: '62 kg', age: '24', dateOfBirth: '2002-04-12' },
  'stu-02': { weight: '74 kg', age: '27', dateOfBirth: '1999-08-19' },
  'stu-03': { weight: '58 kg', age: '23', dateOfBirth: '2003-01-25' },
  'stu-04': { weight: '79 kg', age: '26', dateOfBirth: '2000-11-03' },
  'stu-05': { weight: '81 kg', age: '28', dateOfBirth: '1998-06-14' },
  'stu-06': { weight: '55 kg', age: '22', dateOfBirth: '2004-09-08' },
  'stu-07': { weight: '76 kg', age: '25', dateOfBirth: '2001-03-21' },
  'stu-08': { weight: '60 kg', age: '24', dateOfBirth: '2002-07-30' },
  'stu-09': { weight: '83 kg', age: '29', dateOfBirth: '1997-12-05' },
  'stu-10': { weight: '57 kg', age: '23', dateOfBirth: '2003-05-17' },
};

function computeAgeFromDob(dob: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return '';
  const [y, m, d] = dob.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  const beforeBirthday =
    now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 && age <= 130 ? String(age) : '';
}

function buildSeedState(): AttendanceState {
  const now = new Date();
  const fridays = getFridaysOfMonth(now.getFullYear(), now.getMonth());

  const students: Student[] = [
    { id: 'stu-01', name: 'Amara Okafor', role: 'Group A', email: 'amara.okafor@training.local', phone: DEFAULT_PHONES['stu-01'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-02', name: 'Daniel Mensah', role: 'Group A', email: 'daniel.mensah@training.local', phone: DEFAULT_PHONES['stu-02'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-03', name: 'Sofia Martinez', role: 'Group A', email: 'sofia.martinez@training.local', phone: DEFAULT_PHONES['stu-03'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-04', name: 'Liam Patel', role: 'Group B', email: 'liam.patel@training.local', phone: DEFAULT_PHONES['stu-04'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-05', name: 'Chinedu Nwosu', role: 'Group B', email: 'chinedu.nwosu@training.local', phone: DEFAULT_PHONES['stu-05'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-06', name: 'Hannah Kim', role: 'Group B', email: 'hannah.kim@training.local', phone: DEFAULT_PHONES['stu-06'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-07', name: 'Mateus Silva', role: 'Group C', email: 'mateus.silva@training.local', phone: DEFAULT_PHONES['stu-07'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-08', name: 'Zainab Hassan', role: 'Group C', email: 'zainab.hassan@training.local', phone: DEFAULT_PHONES['stu-08'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-09', name: 'Noah Lindqvist', role: 'Group C', email: 'noah.lindqvist@training.local', phone: DEFAULT_PHONES['stu-09'], joinedAt: isoAtTime(-14, 9, 0) },
    { id: 'stu-10', name: 'Priya Nair', role: 'Group A', email: 'priya.nair@training.local', phone: DEFAULT_PHONES['stu-10'], joinedAt: isoAtTime(-14, 9, 0) },
  ];

  const makeRecords = (
    dateYmd: string,
    entries: Record<string, { status: AttendanceStatus; h?: number; m?: number; note?: string }>
  ): Record<string, AttendanceRecord> => {
    const out: Record<string, AttendanceRecord> = {};
    for (const s of students) {
      const entry = entries[s.id];
      if (!entry || entry.status === 'unmarked') {
        out[s.id] = { status: 'unmarked', timestamp: null, note: '' };
      } else {
        out[s.id] = {
          status: entry.status,
          timestamp: isoForDateAtTime(dateYmd, entry.h ?? 9, entry.m ?? 0),
          note: entry.note ?? '',
        };
      }
    }
    return out;
  };

  const samplePresets: Array<{
    locked: boolean;
    entries: Record<string, { status: AttendanceStatus; h?: number; m?: number; note?: string }>;
  }> = [
    {
      locked: true,
      entries: {
        'stu-01': { status: 'present' as AttendanceStatus, h: 8, m: 52 },
        'stu-02': { status: 'present' as AttendanceStatus, h: 8, m: 55 },
        'stu-03': { status: 'present' as AttendanceStatus, h: 8, m: 58 },
        'stu-04': { status: 'present' as AttendanceStatus, h: 9, m: 2 },
        'stu-05': { status: 'present' as AttendanceStatus, h: 8, m: 49 },
        'stu-06': { status: 'present' as AttendanceStatus, h: 8, m: 56 },
        'stu-07': { status: 'absent' as AttendanceStatus, h: 9, m: 15, note: 'Travel delay' },
        'stu-08': { status: 'present' as AttendanceStatus, h: 8, m: 51 },
        'stu-09': { status: 'present' as AttendanceStatus, h: 9, m: 4 },
        'stu-10': { status: 'present' as AttendanceStatus, h: 8, m: 54 },
      },
    },
    {
      locked: true,
      entries: {
        'stu-01': { status: 'present' as AttendanceStatus, h: 8, m: 50 },
        'stu-02': { status: 'absent' as AttendanceStatus, h: 9, m: 12, note: 'Sick / Medical' },
        'stu-03': { status: 'present' as AttendanceStatus, h: 8, m: 57 },
        'stu-04': { status: 'present' as AttendanceStatus, h: 8, m: 59 },
        'stu-05': { status: 'present' as AttendanceStatus, h: 8, m: 47 },
        'stu-06': { status: 'present' as AttendanceStatus, h: 9, m: 1 },
        'stu-07': { status: 'present' as AttendanceStatus, h: 8, m: 53 },
        'stu-08': { status: 'present' as AttendanceStatus, h: 8, m: 58 },
        'stu-09': { status: 'absent' as AttendanceStatus, h: 9, m: 20, note: 'No prior notice' },
        'stu-10': { status: 'present' as AttendanceStatus, h: 8, m: 54 },
      },
    },
    {
      locked: true,
      entries: {
        'stu-01': { status: 'present' as AttendanceStatus, h: 8, m: 51 },
        'stu-02': { status: 'present' as AttendanceStatus, h: 8, m: 54 },
        'stu-03': { status: 'present' as AttendanceStatus, h: 8, m: 56 },
        'stu-04': { status: 'absent' as AttendanceStatus, h: 9, m: 10, note: 'Sick / Medical' },
        'stu-05': { status: 'present' as AttendanceStatus, h: 8, m: 48 },
        'stu-06': { status: 'present' as AttendanceStatus, h: 8, m: 59 },
        'stu-07': { status: 'absent' as AttendanceStatus, h: 9, m: 18, note: 'Work conflict' },
        'stu-08': { status: 'present' as AttendanceStatus, h: 9, m: 3 },
        'stu-09': { status: 'present' as AttendanceStatus, h: 8, m: 57 },
        'stu-10': { status: 'present' as AttendanceStatus, h: 9, m: 0 },
      },
    },
    {
      locked: false,
      entries: {
        'stu-01': { status: 'present' as AttendanceStatus, h: 8, m: 53 },
        'stu-02': { status: 'present' as AttendanceStatus, h: 8, m: 56 },
        'stu-03': { status: 'present' as AttendanceStatus, h: 9, m: 1 },
        'stu-04': { status: 'present' as AttendanceStatus, h: 8, m: 59 },
        'stu-05': { status: 'present' as AttendanceStatus, h: 8, m: 49 },
        'stu-06': { status: 'absent' as AttendanceStatus, h: 9, m: 14, note: 'Family emergency' },
        'stu-07': { status: 'present' as AttendanceStatus, h: 8, m: 57 },
        'stu-08': { status: 'absent' as AttendanceStatus, h: 9, m: 21, note: 'Travel delay' },
        'stu-09': { status: 'unmarked' as AttendanceStatus },
        'stu-10': { status: 'unmarked' as AttendanceStatus },
      },
    },
    {
      locked: false,
      entries: {},
    },
  ];

  // Leave every attendance record unmarked until marked online with the weekly training code
  const sessions: TrainingSession[] = fridays.map((fri) => ({
    id: `week-${fri.date}`,
    title: fri.title,
    date: fri.date,
    startTime: '09:00',
    endTime: '12:00',
    location: 'Training Hall B',
    instructor: 'David Adeyemi',
    locked: false,
    accessCode: generateAccessCode(fri.date),
    requireAccessCode: true,
    records: makeRecords(fri.date, {}),
  }));

  return {
    schemaVersion: 3,
    programName: 'Friday Training Program',
    cohort: fridays[0]?.monthLabel ?? 'Cohort 2026',
    students,
    memberDetails: { ...DEFAULT_PRIVATE_DETAILS },
    sessions,
    updatedAt: new Date().toISOString(),
  };
}

function loadState(): AttendanceState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as AttendanceState;
      if (Array.isArray(parsed.students) && Array.isArray(parsed.sessions)) {
        // Migrate to schemaVersion 3: every attendance starts unmarked & every week uses date-carrying codes
        if (parsed.schemaVersion !== 3) {
          const fresh = buildSeedState();
          const existingIds = new Set(fresh.students.map((s) => s.id));
          if (parsed.memberDetails) {
            fresh.memberDetails = { ...fresh.memberDetails, ...parsed.memberDetails };
          }
          for (const s of parsed.students) {
            if (!existingIds.has(s.id)) {
              fresh.students.push({
                ...s,
                phone: typeof s.phone === 'string' ? s.phone : '',
              });
              for (const ses of fresh.sessions) {
                ses.records[s.id] = { status: 'unmarked', timestamp: null, note: '' };
              }
            } else if (typeof s.phone === 'string' && s.phone.trim()) {
              const target = fresh.students.find((x) => x.id === s.id);
              if (target) target.phone = s.phone;
            }
          }
          saveState(fresh);
          return fresh;
        }
        let migrated = false;
        if (!parsed.memberDetails) {
          parsed.memberDetails = { ...DEFAULT_PRIVATE_DETAILS };
          migrated = true;
        }
        for (const s of parsed.students) {
          if (typeof s.phone !== 'string') {
            s.phone = DEFAULT_PHONES[s.id] ?? '';
            migrated = true;
          }
        }
        for (const ses of parsed.sessions) {
          if (typeof ses.accessCode !== 'string' || !ses.accessCode.trim() || !ses.accessCode.includes('-')) {
            ses.accessCode = generateAccessCode(ses.date);
            migrated = true;
          }
          if (!ses.requireAccessCode) {
            ses.requireAccessCode = true;
            migrated = true;
          }
        }
        if (migrated) saveState(parsed);
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read saved attendance state; initializing seed data.', err);
  }
  const seed = buildSeedState();
  saveState(seed);
  return seed;
}

function saveState(next: AttendanceState): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist attendance state to disk:', err);
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

let state: AttendanceState = loadState();
const clients = new Set<Response>();

function getPublicState(): Omit<AttendanceState, 'sessions' | 'memberDetails'> & {
  sessions: Omit<TrainingSession, 'accessCode'>[];
} {
  return {
    schemaVersion: state.schemaVersion,
    programName: state.programName,
    cohort: state.cohort,
    // Public students include phone for calling, NEVER weight/age/dateOfBirth
    students: state.students.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      phone: s.phone ?? '',
      joinedAt: s.joinedAt,
    })),
    updatedAt: state.updatedAt,
    sessions: state.sessions.map(({ accessCode: _omit, ...rest }) => rest),
  };
}

function getMemberDetailsMap(): Record<string, MemberPrivateDetails> {
  return state.memberDetails ?? {};
}

function getSessionCodes(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of state.sessions) {
    map[s.id] = s.accessCode;
  }
  return map;
}

function broadcastEvent(eventName: string, payload: unknown): void {
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(serialized);
    } catch {
      clients.delete(res);
    }
  }
}

function commitState(): void {
  state.updatedAt = new Date().toISOString();
  saveState(state);
  broadcastEvent('state', { state: getPublicState(), viewers: clients.size });
}

const app = express();
app.use(express.json({ limit: '128kb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, viewers: clients.size });
});

// Get current public state (never includes session accessCode)
app.get('/api/state', (_req, res) => {
  res.json({ state: getPublicState(), viewers: clients.size });
});

// Real-time Server-Sent Events stream
app.get('/api/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.add(res);
  res.write(`event: init\ndata: ${JSON.stringify({ state: getPublicState(), viewers: clients.size })}\n\n`);
  broadcastEvent('presence', { viewers: clients.size });

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
      clients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    clients.delete(res);
    broadcastEvent('presence', { viewers: clients.size });
  });
});

// Admin auth status
app.get('/api/admin/status', (req: Request, res: Response) => {
  const authenticated = Boolean(adminCreds) && isAdminAuthenticated(req);
  res.json({
    isConfigured: Boolean(adminCreds),
    authenticated,
    codes: authenticated ? getSessionCodes() : undefined,
    memberDetails: authenticated ? getMemberDetailsMap() : undefined,
  });
});

// First-time Admin passcode setup (only allowed if not configured yet)
app.post('/api/admin/setup', (req: Request, res: Response) => {
  if (adminCreds) {
    res.status(409).json({ error: 'Admin passcode is already configured. Please sign in instead.' });
    return;
  }
  const passcode = sanitizeString(req.body?.passcode, 100);
  if (passcode.length < 6) {
    res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
    return;
  }
  const { salt, hash } = hashPasscode(passcode);
  adminCreds = { salt, hash, updatedAt: new Date().toISOString() };
  saveAdminCreds(adminCreds);

  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
  res.status(201).json({
    token,
    isConfigured: true,
    authenticated: true,
    codes: getSessionCodes(),
    memberDetails: getMemberDetailsMap(),
  });
});

// Admin login (rate-limited)
app.post('/api/admin/login', (req: Request, res: Response) => {
  if (!adminCreds) {
    res.status(400).json({ error: 'No admin passcode configured yet. Set one up first.' });
    return;
  }
  const limitKey = getClientKey(req, 'admin-login');
  if (isRateLimited(limitKey)) {
    res.status(429).json({ error: 'Too many failed attempts. Please wait a few minutes and try again.' });
    return;
  }
  const passcode = sanitizeString(req.body?.passcode, 100);
  if (!verifyPasscode(passcode, adminCreds)) {
    recordLoginFailure(limitKey);
    res.status(401).json({ error: 'Incorrect admin passcode.' });
    return;
  }
  clearLoginFailures(limitKey);
  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
  res.json({
    token,
    isConfigured: true,
    authenticated: true,
    codes: getSessionCodes(),
    memberDetails: getMemberDetailsMap(),
  });
});

// Admin logout
app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) adminTokens.delete(token);
  res.json({ ok: true });
});

// Admin: fetch session check-in codes
app.get('/api/admin/codes', requireAdmin, (_req: Request, res: Response) => {
  res.json({ codes: getSessionCodes() });
});

// Admin: fetch private member details (weight, age, dateOfBirth ONLY for admin)
app.get('/api/admin/member-details', requireAdmin, (_req: Request, res: Response) => {
  res.json({ memberDetails: getMemberDetailsMap() });
});

// Admin: change passcode
app.post('/api/admin/change-passcode', requireAdmin, (req: Request, res: Response) => {
  const currentPasscode = sanitizeString(req.body?.currentPasscode, 100);
  const newPasscode = sanitizeString(req.body?.newPasscode, 100);
  if (!adminCreds || !verifyPasscode(currentPasscode, adminCreds)) {
    res.status(403).json({ error: 'Current admin passcode is incorrect.' });
    return;
  }
  if (newPasscode.length < 6) {
    res.status(400).json({ error: 'New admin passcode must be at least 6 characters.' });
    return;
  }
  const { salt, hash } = hashPasscode(newPasscode);
  adminCreds = { salt, hash, updatedAt: new Date().toISOString() };
  saveAdminCreds(adminCreds);
  res.json({ ok: true });
});

// Update program details (Admin only)
app.patch('/api/program', requireAdmin, (req: Request, res: Response) => {
  const programName = sanitizeString(req.body?.programName, 80);
  const cohort = sanitizeString(req.body?.cohort, 40);
  if (programName) state.programName = programName;
  if (cohort) state.cohort = cohort;
  commitState();
  res.json({ state: getPublicState() });
});

// Add student (Admin only — supports phone + private weight/age/dateOfBirth)
app.post('/api/students', requireAdmin, (req: Request, res: Response) => {
  const name = sanitizeString(req.body?.name, 80);
  if (!name) {
    res.status(400).json({ error: 'Student name is required.' });
    return;
  }
  const role = sanitizeString(req.body?.role, 40) || 'General';
  const email = sanitizeString(req.body?.email, 120);
  const phone = sanitizeString(req.body?.phone, 40);

  const student: Student = {
    id: `stu-${crypto.randomUUID().slice(0, 8)}`,
    name,
    role,
    email,
    phone,
    joinedAt: new Date().toISOString(),
  };

  state.students.push(student);

  if (!state.memberDetails) state.memberDetails = {};
  const dob = sanitizeString(req.body?.dateOfBirth, 20);
  const validDob = /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : '';
  const ageInput = sanitizeString(req.body?.age, 10);
  state.memberDetails[student.id] = {
    weight: sanitizeString(req.body?.weight, 24),
    dateOfBirth: validDob,
    age: ageInput || computeAgeFromDob(validDob),
  };

  for (const session of state.sessions) {
    session.records[student.id] = {
      status: 'unmarked',
      timestamp: null,
      note: '',
    };
  }
  commitState();
  res.status(201).json({
    student,
    memberDetails: getMemberDetailsMap(),
    state: getPublicState(),
  });
});

// Edit student (Admin only — supports phone + private weight/age/dateOfBirth)
app.patch('/api/students/:studentId', requireAdmin, (req: Request, res: Response) => {
  const student = state.students.find((s) => s.id === req.params.studentId);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (req.body?.name !== undefined) {
    const name = sanitizeString(req.body.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Student name cannot be empty.' });
      return;
    }
    student.name = name;
  }
  if (req.body?.role !== undefined) {
    student.role = sanitizeString(req.body.role, 40) || 'General';
  }
  if (req.body?.email !== undefined) {
    student.email = sanitizeString(req.body.email, 120);
  }
  if (req.body?.phone !== undefined) {
    student.phone = sanitizeString(req.body.phone, 40);
  }

  if (!state.memberDetails) state.memberDetails = {};
  const existing = state.memberDetails[student.id] ?? { weight: '', age: '', dateOfBirth: '' };
  if (
    req.body?.weight !== undefined ||
    req.body?.age !== undefined ||
    req.body?.dateOfBirth !== undefined
  ) {
    const nextDob =
      req.body?.dateOfBirth !== undefined
        ? /^\d{4}-\d{2}-\d{2}$/.test(sanitizeString(req.body.dateOfBirth, 20))
          ? sanitizeString(req.body.dateOfBirth, 20)
          : ''
        : existing.dateOfBirth;
    const nextAge =
      req.body?.age !== undefined
        ? sanitizeString(req.body.age, 10)
        : nextDob !== existing.dateOfBirth
        ? computeAgeFromDob(nextDob)
        : existing.age;
    state.memberDetails[student.id] = {
      weight: req.body?.weight !== undefined ? sanitizeString(req.body.weight, 24) : existing.weight,
      age: nextAge,
      dateOfBirth: nextDob,
    };
  }

  commitState();
  res.json({ student, memberDetails: getMemberDetailsMap(), state: getPublicState() });
});

// Delete student (Admin only)
app.delete('/api/students/:studentId', requireAdmin, (req: Request, res: Response) => {
  const idx = state.students.findIndex((s) => s.id === req.params.studentId);
  if (idx === -1) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const [removed] = state.students.splice(idx, 1);
  if (state.memberDetails) delete state.memberDetails[removed.id];
  for (const session of state.sessions) {
    delete session.records[removed.id];
  }
  commitState();
  res.json({
    memberDetails: getMemberDetailsMap(),
    state: getPublicState(),
  });
});

// Generate all Friday weeks for a given month (Admin only)
app.post('/api/sessions/generate-month', requireAdmin, (req: Request, res: Response) => {
  const year = Number(req.body?.year);
  const month = Number(req.body?.month); // 1..12
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    res.status(400).json({ error: 'Please select a valid month and year.' });
    return;
  }
  const fridays = getFridaysOfMonth(year, month - 1);
  const existingDates = new Set(state.sessions.map((s) => s.date));
  let added = 0;

  for (const fri of fridays) {
    if (existingDates.has(fri.date)) continue;
    const records: Record<string, AttendanceRecord> = {};
    for (const s of state.students) {
      records[s.id] = { status: 'unmarked', timestamp: null, note: '' };
    }
    state.sessions.push({
      id: `week-${fri.date}`,
      title: fri.title,
      date: fri.date,
      startTime: '09:00',
      endTime: '12:00',
      location: 'Training Hall B',
      instructor: 'David Adeyemi',
      locked: false,
      accessCode: generateAccessCode(fri.date),
      requireAccessCode: true,
      records,
    });
    added += 1;
  }

  state.sessions.sort((a, b) => a.date.localeCompare(b.date));
  commitState();
  res.json({ added, codes: getSessionCodes(), state: getPublicState() });
});

// Create session (Admin only)
app.post('/api/sessions', requireAdmin, (req: Request, res: Response) => {
  const title = sanitizeString(req.body?.title, 100);
  if (!title) {
    res.status(400).json({ error: 'Session title is required.' });
    return;
  }
  const dateRaw = sanitizeString(req.body?.date, 20);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : formatDateOffset(0);
  const startTimeRaw = sanitizeString(req.body?.startTime, 10);
  const startTime = /^\d{2}:\d{2}$/.test(startTimeRaw) ? startTimeRaw : '09:00';
  const endTimeRaw = sanitizeString(req.body?.endTime, 10);
  const endTime = /^\d{2}:\d{2}$/.test(endTimeRaw) ? endTimeRaw : '12:00';
  const location = sanitizeString(req.body?.location, 80) || 'Main Training Room';
  const instructor = sanitizeString(req.body?.instructor, 80) || 'Instructor';

  const records: Record<string, AttendanceRecord> = {};
  for (const s of state.students) {
    records[s.id] = { status: 'unmarked', timestamp: null, note: '' };
  }

  const session: TrainingSession = {
    id: `ses-${crypto.randomUUID().slice(0, 8)}`,
    title,
    date,
    startTime,
    endTime,
    location,
    instructor,
    locked: false,
    accessCode: generateAccessCode(date),
    requireAccessCode: true,
    records,
  };

  state.sessions.push(session);
  commitState();
  const { accessCode: _omit, ...publicSession } = session;
  res.status(201).json({ session: publicSession, codes: getSessionCodes(), state: getPublicState() });
});

// Update session metadata, code, or lock state (Admin only)
app.patch('/api/sessions/:sessionId', requireAdmin, (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  if (req.body?.title !== undefined) {
    const title = sanitizeString(req.body.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Session title cannot be empty.' });
      return;
    }
    session.title = title;
  }
  if (req.body?.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date))) {
    session.date = String(req.body.date);
  }
  if (req.body?.startTime !== undefined && /^\d{2}:\d{2}$/.test(String(req.body.startTime))) {
    session.startTime = String(req.body.startTime);
  }
  if (req.body?.endTime !== undefined && /^\d{2}:\d{2}$/.test(String(req.body.endTime))) {
    session.endTime = String(req.body.endTime);
  }
  if (req.body?.location !== undefined) {
    session.location = sanitizeString(req.body.location, 80);
  }
  if (req.body?.instructor !== undefined) {
    session.instructor = sanitizeString(req.body.instructor, 80);
  }
  if (typeof req.body?.locked === 'boolean') {
    session.locked = req.body.locked;
  }
  if (typeof req.body?.requireAccessCode === 'boolean') {
    session.requireAccessCode = req.body.requireAccessCode;
  }
  if (req.body?.accessCode !== undefined) {
    const code = sanitizeString(req.body.accessCode, 12).replace(/\s+/g, '');
    if (code.length < 4) {
      res.status(400).json({ error: 'Check-in code must be at least 4 characters.' });
      return;
    }
    session.accessCode = code;
  }
  if (req.body?.meetUrl !== undefined) {
    if (req.body.meetUrl === null || String(req.body.meetUrl).trim() === '') {
      session.meetUrl = null;
      session.meetCode = null;
    } else {
      const rawUrl = String(req.body.meetUrl).trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Please provide a valid Google Meet link.' });
        return;
      }
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'meet.google.com') {
        res.status(400).json({ error: 'Meeting link must be an https://meet.google.com URL.' });
        return;
      }
      session.meetUrl = parsed.toString();
      if (req.body?.meetCode !== undefined) {
        const cleanCode = sanitizeString(req.body.meetCode, 40).replace(/[^a-zA-Z0-9-]/g, '');
        session.meetCode = cleanCode || null;
      }
    }
  }
  commitState();
  const { accessCode: _omit, ...publicSession } = session;
  res.json({ session: publicSession, codes: getSessionCodes(), state: getPublicState() });
});

// Regenerate a session's training check-in code (Admin only)
app.post('/api/sessions/:sessionId/regenerate-code', requireAdmin, (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  session.accessCode = generateAccessCode(session.date);
  commitState();
  res.json({ codes: getSessionCodes(), state: getPublicState() });
});

// Verify a trainee's session check-in code (server-side, constant-time)
app.post('/api/checkin/:sessionId/verify-code', (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Week not found.' });
    return;
  }
  if (session.locked) {
    res.status(409).json({ error: 'This week is locked by the instructor.' });
    return;
  }
  const code = sanitizeString(req.body?.code, 40);
  if (!codesMatch(code, session.accessCode)) {
    res.status(403).json({
      error: 'Invalid weekly training code. Ask your admin for the code shown in the Admin Portal.',
    });
    return;
  }
  res.json({
    verified: true,
    trainingDate: session.date,
    codeDateTag: getTrainingDayPrefix(session.date),
  });
});

// Members register attendance using the weekly code shared by the Admin (blocked when locked)
app.post('/api/checkin/:sessionId/register', (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Week not found.' });
    return;
  }
  if (session.locked) {
    res.status(409).json({ error: 'This day is locked. Attendance can no longer be submitted.' });
    return;
  }
  const isAdmin = isAdminAuthenticated(req);
  const code = sanitizeString(req.body?.code, 40);
  if (!isAdmin && !codesMatch(code, session.accessCode)) {
    res.status(403).json({
      error: 'A valid training code from the Admin is required to mark attendance.',
    });
    return;
  }
  const studentId = sanitizeString(req.body?.studentId, 40);
  const student = state.students.find((s) => s.id === studentId);
  if (!student) {
    res.status(403).json({
      error: 'Only students enrolled in this training roster can register.',
    });
    return;
  }
  const rawStatus = String(req.body?.status ?? '');
  if (rawStatus !== 'present' && rawStatus !== 'absent') {
    res.status(400).json({ error: 'Please select Present or Absent.' });
    return;
  }
  const note = sanitizeString(req.body?.note, 200);
  const realNow = new Date().toISOString();
  const customTimestamp = parseValidTimestamp(req.body?.timestamp);
  const timestamp = customTimestamp ?? realNow;

  session.records[student.id] = {
    status: rawStatus,
    timestamp,
    markedAt: realNow,
    trainingDate: session.date,
    codeDateTag: getTrainingDayPrefix(session.date),
    note: rawStatus === 'absent' ? note : '',
  };

  commitState();
  res.json({ state: getPublicState(), record: session.records[student.id] });
});

// Delete session (Admin only)
app.delete('/api/sessions/:sessionId', requireAdmin, (req: Request, res: Response) => {
  if (state.sessions.length <= 1) {
    res.status(400).json({ error: 'At least one training session must remain.' });
    return;
  }
  const idx = state.sessions.findIndex((s) => s.id === req.params.sessionId);
  if (idx === -1) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  state.sessions.splice(idx, 1);
  commitState();
  res.json({ state: getPublicState(), codes: getSessionCodes() });
});

// Update single student's attendance (requires valid weekly code OR Admin sign-in)
app.patch('/api/sessions/:sessionId/records/:studentId', (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Week not found.' });
    return;
  }
  if (session.locked) {
    res.status(409).json({ error: 'This day is locked. Unlock it in the Admin Portal to edit attendance.' });
    return;
  }
  const isAdmin = isAdminAuthenticated(req);
  if (!isAdmin) {
    const providedCode = sanitizeString(req.body?.code ?? req.headers['x-training-code'], 40);
    if (!codesMatch(providedCode, session.accessCode)) {
      res.status(403).json({
        error: 'Enter the training code shared by your Admin to mark attendance.',
      });
      return;
    }
  }
  const studentExists = state.students.some((s) => s.id === req.params.studentId);
  if (!studentExists) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const current = session.records[req.params.studentId] ?? {
    status: 'unmarked' as AttendanceStatus,
    timestamp: null,
    note: '',
  };

  let nextStatus = current.status;
  let nextTimestamp = current.timestamp;
  let nextMarkedAt = current.markedAt ?? null;
  let nextTrainingDate = current.trainingDate ?? null;
  let nextCodeDateTag = current.codeDateTag ?? null;
  const realNow = new Date().toISOString();

  if (req.body?.status !== undefined) {
    const rawStatus = String(req.body.status);
    if (!VALID_STATUSES.has(rawStatus)) {
      res.status(400).json({ error: 'Invalid attendance status.' });
      return;
    }
    nextStatus = rawStatus as AttendanceStatus;
    if (nextStatus === 'unmarked') {
      nextTimestamp = null;
      nextMarkedAt = null;
      nextTrainingDate = null;
      nextCodeDateTag = null;
    } else if (current.status !== nextStatus || !current.timestamp) {
      nextTimestamp = realNow;
      nextMarkedAt = realNow;
      nextTrainingDate = session.date;
      nextCodeDateTag = getTrainingDayPrefix(session.date);
    }
  }

  if (req.body?.timestamp !== undefined) {
    if (req.body.timestamp === null || req.body.timestamp === '') {
      nextTimestamp = null;
    } else {
      const parsedTs = parseValidTimestamp(req.body.timestamp);
      if (!parsedTs) {
        res.status(400).json({ error: 'Invalid date/time value.' });
        return;
      }
      nextTimestamp = parsedTs;
      if (!nextMarkedAt) nextMarkedAt = realNow;
      if (!nextTrainingDate) nextTrainingDate = session.date;
      if (!nextCodeDateTag) nextCodeDateTag = getTrainingDayPrefix(session.date);
    }
  }

  const nextNote = req.body?.note !== undefined ? sanitizeString(req.body.note, 200) : current.note;

  session.records[req.params.studentId] = {
    status: nextStatus,
    timestamp: nextTimestamp,
    markedAt: nextMarkedAt,
    trainingDate: nextTrainingDate,
    codeDateTag: nextCodeDateTag,
    note: nextNote,
  };

  commitState();
  res.json({ state: getPublicState() });
});

// Bulk mark attendance in a week (Admin only — trainees can only mark themselves)
app.post('/api/sessions/:sessionId/mark-all', requireAdmin, (req: Request, res: Response) => {
  const session = state.sessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Week not found.' });
    return;
  }
  if (session.locked) {
    res.status(409).json({ error: 'This week is locked. Unlock it to edit attendance.' });
    return;
  }
  const rawStatus = String(req.body?.status ?? '');
  if (!VALID_STATUSES.has(rawStatus)) {
    res.status(400).json({ error: 'Invalid status for bulk action.' });
    return;
  }
  const targetStatus = rawStatus as AttendanceStatus;
  const onlyUnmarked = Boolean(req.body?.onlyUnmarked);
  const realNow = new Date().toISOString();
  const codeTag = getTrainingDayPrefix(session.date);

  for (const s of state.students) {
    const existing = session.records[s.id] ?? { status: 'unmarked', timestamp: null, note: '' };
    if (onlyUnmarked && existing.status !== 'unmarked') continue;
    session.records[s.id] = {
      status: targetStatus,
      timestamp: targetStatus === 'unmarked' ? null : realNow,
      markedAt: targetStatus === 'unmarked' ? null : realNow,
      trainingDate: targetStatus === 'unmarked' ? null : session.date,
      codeDateTag: targetStatus === 'unmarked' ? null : codeTag,
      note: targetStatus === 'unmarked' ? '' : existing.note,
    };
  }

  commitState();
  res.json({ state: getPublicState() });
});

// Reset sample data (Admin only)
app.post('/api/reset-demo', requireAdmin, (_req: Request, res: Response) => {
  state = buildSeedState();
  commitState();
  res.json({ state: getPublicState(), codes: getSessionCodes() });
});

// ---------------------------------------------------------------------------
// Live Video Room Signaling, Presence, Raise Hand & Chat (in-memory SSE)
// ---------------------------------------------------------------------------
interface VideoPeer {
  res: Response;
  peerId: string;
  name: string;
  studentId: string;
  handRaised: boolean;
  joinedAt: string;
}

interface VideoChatMessage {
  id: string;
  peerId: string;
  name: string;
  text: string;
  timestamp: string;
}

const videoRooms = new Map<string, Map<string, VideoPeer>>();
const videoChat = new Map<string, VideoChatMessage[]>();

function sanitizeRoomId(raw: unknown): string {
  const cleaned = sanitizeString(raw, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'default-room';
}

function getRoomPeerList(roomId: string) {
  const room = videoRooms.get(roomId);
  if (!room) return [];
  return Array.from(room.values()).map((p) => ({
    peerId: p.peerId,
    name: p.name,
    studentId: p.studentId,
    handRaised: p.handRaised,
    joinedAt: p.joinedAt,
  }));
}

function broadcastVideoEvent(roomId: string, event: string, data: unknown, excludePeerId?: string): void {
  const room = videoRooms.get(roomId);
  if (!room) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const [peerId, peer] of room.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    try {
      peer.res.write(frame);
    } catch {
      room.delete(peerId);
    }
  }
}

app.get('/api/video/events', (req: Request, res: Response) => {
  const roomId = sanitizeRoomId(req.query.room);
  const peerId = sanitizeString(req.query.peerId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  const name = sanitizeString(req.query.name, 80) || 'Member';
  const studentId = sanitizeString(req.query.studentId, 64);

  if (!peerId) {
    res.status(400).json({ error: 'peerId is required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let room = videoRooms.get(roomId);
  if (!room) {
    room = new Map<string, VideoPeer>();
    videoRooms.set(roomId, room);
  }

  const peer: VideoPeer = {
    res,
    peerId,
    name,
    studentId,
    handRaised: false,
    joinedAt: new Date().toISOString(),
  };
  room.set(peerId, peer);

  const peers = getRoomPeerList(roomId);
  const messages = videoChat.get(roomId) ?? [];
  res.write(`event: init\ndata: ${JSON.stringify({ room: roomId, peers, messages })}\n\n`);

  broadcastVideoEvent(roomId, 'peers', { peers, joinedPeerId: peerId }, peerId);

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    const activeRoom = videoRooms.get(roomId);
    if (activeRoom && activeRoom.get(peerId) === peer) {
      activeRoom.delete(peerId);
      if (activeRoom.size === 0) {
        videoRooms.delete(roomId);
      } else {
        broadcastVideoEvent(roomId, 'peers', {
          peers: getRoomPeerList(roomId),
          leftPeerId: peerId,
        });
      }
    }
  });
});

app.post('/api/video/signal', (req: Request, res: Response) => {
  const roomId = sanitizeRoomId(req.body?.room);
  const from = sanitizeString(req.body?.from, 64);
  const to = sanitizeString(req.body?.to, 64);
  const signal = req.body?.signal;
  if (!from || !to || !signal || typeof signal !== 'object') {
    res.status(400).json({ error: 'Invalid signaling payload.' });
    return;
  }
  const room = videoRooms.get(roomId);
  const target = room?.get(to);
  if (!target) {
    res.status(404).json({ error: 'Peer not found in room.' });
    return;
  }
  try {
    target.res.write(`event: signal\ndata: ${JSON.stringify({ from, signal })}\n\n`);
    res.json({ ok: true });
  } catch {
    room?.delete(to);
    res.status(410).json({ error: 'Peer disconnected.' });
  }
});

app.post('/api/video/chat', (req: Request, res: Response) => {
  const roomId = sanitizeRoomId(req.body?.room);
  const peerId = sanitizeString(req.body?.peerId, 64);
  const name = sanitizeString(req.body?.name, 80) || 'Member';
  const text = sanitizeString(req.body?.text, 400);
  if (!text) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  const message: VideoChatMessage = {
    id: crypto.randomUUID().slice(0, 10),
    peerId,
    name,
    text,
    timestamp: new Date().toISOString(),
  };
  const existing = videoChat.get(roomId) ?? [];
  existing.push(message);
  if (existing.length > 50) existing.splice(0, existing.length - 50);
  videoChat.set(roomId, existing);
  broadcastVideoEvent(roomId, 'chat', message);
  res.status(201).json({ message });
});

app.post('/api/video/hand', (req: Request, res: Response) => {
  const roomId = sanitizeRoomId(req.body?.room);
  const peerId = sanitizeString(req.body?.peerId, 64);
  const raised = Boolean(req.body?.raised);
  const room = videoRooms.get(roomId);
  const peer = room?.get(peerId);
  if (!peer) {
    res.status(404).json({ error: 'Participant not found.' });
    return;
  }
  peer.handRaised = raised;
  broadcastVideoEvent(roomId, 'peers', { peers: getRoomPeerList(roomId) });
  res.json({ ok: true });
});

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Record Secure server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Record Secure server:', err);
  process.exit(1);
});
