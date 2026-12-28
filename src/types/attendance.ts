export type AttendanceStatus = 'present' | 'absent' | 'unmarked';

export type NavView = 'attendance' | 'video' | 'admin';

export type AdminTab =
  | 'overview'
  | 'notices'
  | 'meet'
  | 'rollcall'
  | 'absentees'
  | 'weeks'
  | 'students'
  | 'archive';

export type FilterStatus = 'all' | AttendanceStatus;

export const ABSENCE_REASON_PRESETS: readonly string[] = [
  'Sick / Medical',
  'Travel delay',
  'Work conflict',
  'Family emergency',
  'No prior notice',
];

export interface Student {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  joinedAt: string;
  archived?: boolean;
  archivedAt?: string | null;
}

export interface ProgressLogEntry {
  id: string;
  date: string;
  weight: string;
  note: string;
  createdAt: string;
}

export interface MemberPrivateDetails {
  weight: string;
  age: string;
  dateOfBirth: string;
  progressLogs?: ProgressLogEntry[];
}

export interface AttendanceRecord {
  status: AttendanceStatus;
  timestamp: string | null;
  markedAt?: string | null;
  trainingDate?: string | null;
  codeDateTag?: string | null;
  note: string;
}

export interface TrainingSession {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  instructor: string;
  locked: boolean;
  accessCode?: string;
  requireAccessCode: boolean;
  meetUrl?: string | null;
  meetCode?: string | null;
  topic?: string;
  notes?: string;
  resourceUrl?: string | null;
  recordingUrl?: string | null;
  archived?: boolean;
  archivedAt?: string | null;
  records: Record<string, AttendanceRecord>;
}

export interface AttendanceState {
  programName: string;
  cohort: string;
  students: Student[];
  sessions: TrainingSession[];
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionStats {
  total: number;
  present: number;
  absent: number;
  unmarked: number;
  marked: number;
  attendancePercent: number;
  completionPercent: number;
}

export interface StudentStats {
  sessionsTotal: number;
  present: number;
  absent: number;
  unmarked: number;
  attendancePercent: number;
}
