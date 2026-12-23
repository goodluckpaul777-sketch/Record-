import type {
  AttendanceRecord,
  AttendanceState,
  SessionStats,
  Student,
  StudentStats,
  TrainingSession,
} from '../types/attendance';

export function getActiveStudents(students: Student[]): Student[] {
  return students.filter((s) => !s.archived);
}

export function getArchivedStudents(students: Student[]): Student[] {
  return students.filter((s) => Boolean(s.archived));
}

export function getActiveSessions(sessions: TrainingSession[]): TrainingSession[] {
  return sessions.filter((s) => !s.archived);
}

export function getArchivedSessions(sessions: TrainingSession[]): TrainingSession[] {
  return sessions.filter((s) => Boolean(s.archived));
}

export function isSessionOlderThanMonths(ymd: string, months = 5): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  const sessionDate = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(sessionDate.getTime())) return false;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);
  return sessionDate.getTime() < cutoff.getTime();
}

export function getRecord(session: TrainingSession, studentId: string): AttendanceRecord {
  return (
    session.records[studentId] ?? {
      status: 'unmarked',
      timestamp: null,
      note: '',
    }
  );
}

export function calculateSessionStats(
  session: TrainingSession,
  totalStudentIds: string[]
): SessionStats {
  const total = totalStudentIds.length;
  let present = 0;
  let absent = 0;
  let unmarked = 0;

  for (const id of totalStudentIds) {
    const status = getRecord(session, id).status;
    if (status === 'present') present += 1;
    else if (status === 'absent') absent += 1;
    else unmarked += 1;
  }

  const marked = present + absent;
  const attendancePercent = total > 0 ? (present / total) * 100 : 0;
  const completionPercent = total > 0 ? (marked / total) * 100 : 0;

  return {
    total,
    present,
    absent,
    unmarked,
    marked,
    attendancePercent,
    completionPercent,
  };
}

export function calculateOverallStats(state: AttendanceState): {
  totalSlots: number;
  presentSlots: number;
  absentSlots: number;
  unmarkedSlots: number;
  averageSessionPercent: number;
} {
  const activeStudents = getActiveStudents(state.students);
  const activeSessions = getActiveSessions(state.sessions);
  const studentIds = activeStudents.map((s) => s.id);
  let totalSlots = 0;
  let presentSlots = 0;
  let absentSlots = 0;
  let unmarkedSlots = 0;
  let percentSum = 0;

  for (const session of activeSessions) {
    const stats = calculateSessionStats(session, studentIds);
    totalSlots += stats.total;
    presentSlots += stats.present;
    absentSlots += stats.absent;
    unmarkedSlots += stats.unmarked;
    percentSum += stats.attendancePercent;
  }

  const averageSessionPercent =
    activeSessions.length > 0 ? percentSum / activeSessions.length : 0;

  return {
    totalSlots,
    presentSlots,
    absentSlots,
    unmarkedSlots,
    averageSessionPercent,
  };
}

export function calculateStudentStats(
  studentId: string,
  sessions: TrainingSession[]
): StudentStats {
  const sessionsTotal = sessions.length;
  let present = 0;
  let absent = 0;
  let unmarked = 0;

  for (const session of sessions) {
    const status = getRecord(session, studentId).status;
    if (status === 'present') present += 1;
    else if (status === 'absent') absent += 1;
    else unmarked += 1;
  }

  const attendancePercent = sessionsTotal > 0 ? (present / sessionsTotal) * 100 : 0;

  return {
    sessionsTotal,
    present,
    absent,
    unmarked,
    attendancePercent,
  };
}

export function calculateStudentStreak(
  studentId: string,
  sessions: TrainingSession[]
): { best: number; current: number } {
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  let best = 0;
  let running = 0;
  for (const ses of sorted) {
    const status = getRecord(ses, studentId).status;
    if (status === 'present') {
      running += 1;
      if (running > best) best = running;
    } else if (status === 'absent') {
      running = 0;
    }
  }
  return { best, current: running };
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(1)}%`;
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateWithDay(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCheckInTime(isoTimestamp: string | null): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDayAndTime(isoTimestamp: string | null): { day: string; time: string } {
  if (!isoTimestamp) return { day: '—', time: '' };
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return { day: '—', time: '' };
  const day = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const time = date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return { day, time };
}

export function formatRegisterDateTime(isoTimestamp: string | null): string {
  if (!isoTimestamp) return '—';
  const { day, time } = formatDayAndTime(isoTimestamp);
  return time ? `${day} · ${time}` : day;
}

export function formatRealTimeStamp(isoTimestamp: string | null): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatTrainingDayShort(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function toDatetimeLocalValue(isoTimestamp: string | null): string {
  const date = isoTimestamp ? new Date(isoTimestamp) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function computeAgeFromDob(dob: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return '';
  const [y, m, d] = dob.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  if (Number.isNaN(birth.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? String(age) : '';
}

export function formatTelHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

export function normalizeSafeUrl(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildCsvExport(state: AttendanceState): string {
  const activeStudents = getActiveStudents(state.students);
  const activeSessions = getActiveSessions(state.sessions);
  const escape = (val: string | number): string => {
    const str = String(val);
    if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const sessionHeaders = activeSessions.flatMap((s) => [
    `${s.title} (${s.date}) Status`,
    `${s.title} (${s.date}) Day & Time`,
    `${s.title} (${s.date}) Absence Reason / Note`,
  ]);

  const header = ['Student Name', 'Group', 'Phone', 'Email', ...sessionHeaders, 'Overall %'];
  const rows: string[][] = [header.map(escape)];

  for (const student of activeStudents) {
    const stats = calculateStudentStats(student.id, activeSessions);
    const cells: (string | number)[] = [student.name, student.role, student.phone, student.email];
    for (const session of activeSessions) {
      const rec = getRecord(session, student.id);
      cells.push(
        rec.status,
        rec.timestamp ? formatRegisterDateTime(rec.timestamp) : '',
        rec.note
      );
    }
    cells.push(formatPercent(stats.attendancePercent));
    rows.push(cells.map(escape));
  }

  const studentIds = activeStudents.map((s) => s.id);
  const summaryCells: (string | number)[] = ['Week Attendance %', '', '', ''];
  for (const session of activeSessions) {
    const st = calculateSessionStats(session, studentIds);
    summaryCells.push(
      formatPercent(st.attendancePercent),
      `${st.present}/${st.total} present`,
      `${st.absent} absent`
    );
  }
  const overall = calculateOverallStats(state);
  summaryCells.push(formatPercent(overall.averageSessionPercent));
  rows.push(summaryCells.map(escape));

  return rows.map((r) => r.join(',')).join('\n');
}

export function buildTextSummary(state: AttendanceState, session: TrainingSession): string {
  const activeStudents = getActiveStudents(state.students);
  const studentIds = activeStudents.map((s) => s.id);
  const stats = calculateSessionStats(session, studentIds);
  const presentNames = activeStudents
    .filter((s) => getRecord(session, s.id).status === 'present')
    .map((s) => {
      const rec = getRecord(session, s.id);
      return `${s.name} (${formatRegisterDateTime(rec.timestamp)})`;
    });
  const absentNames = activeStudents
    .filter((s) => getRecord(session, s.id).status === 'absent')
    .map((s) => {
      const rec = getRecord(session, s.id);
      const stamp = rec.timestamp ? ` · ${formatRegisterDateTime(rec.timestamp)}` : '';
      return rec.note ? `${s.name} — ${rec.note}${stamp}` : `${s.name}${stamp}`;
    });
  const unmarkedNames = activeStudents
    .filter((s) => getRecord(session, s.id).status === 'unmarked')
    .map((s) => s.name);

  const lines = [
    `${state.programName} — ${session.title}`,
    `Day & Date: ${formatDateWithDay(session.date)} · ${session.startTime}–${session.endTime} · ${session.location}`,
    ...(session.topic ? [`Topic: ${session.topic}`] : []),
    `Attendance: ${formatPercent(stats.attendancePercent)} (${stats.present}/${stats.total} present, ${stats.absent} absent, ${stats.unmarked} unmarked)`,
    '',
    `Present (${presentNames.length}): ${presentNames.length ? presentNames.join('; ') : 'None'}`,
    `Absent (${absentNames.length}): ${absentNames.length ? absentNames.join('; ') : 'None'}`,
  ];
  if (unmarkedNames.length > 0) {
    lines.push(`Unmarked (${unmarkedNames.length}): ${unmarkedNames.join(', ')}`);
  }
  return lines.join('\n');
}
