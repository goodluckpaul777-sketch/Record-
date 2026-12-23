import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseStudent {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  joinedAt: string;
}

export interface SupabaseMemberPrivateDetails {
  weight: string;
  age: string;
  dateOfBirth: string;
}

export interface SupabaseAttendanceRecord {
  status: 'present' | 'absent' | 'unmarked';
  timestamp: string | null;
  markedAt?: string | null;
  trainingDate?: string | null;
  codeDateTag?: string | null;
  note: string;
}

export interface SupabaseTrainingSession {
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
  records: Record<string, SupabaseAttendanceRecord>;
}

export interface SupabaseAttendanceState {
  schemaVersion?: number;
  programName: string;
  cohort: string;
  students: SupabaseStudent[];
  memberDetails?: Record<string, SupabaseMemberPrivateDetails>;
  sessions: SupabaseTrainingSession[];
  updatedAt: string;
}

export interface SupabaseAdminCreds {
  salt: string;
  hash: string;
  updatedAt: string;
}

let cachedClient: SupabaseClient | null = null;
let lastWarnAt = 0;

function warnOnceThrottled(message: string, err?: unknown): void {
  const now = Date.now();
  if (now - lastWarnAt < 30_000) return;
  lastWarnAt = now;
  if (err) {
    console.warn(message, err);
  } else {
    console.warn(message);
  }
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  const url = process.env.SUPABASE_URL!.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: (input, init) => {
        const timeoutSignal = AbortSignal.timeout(6000);
        const signal = init?.signal
          ? AbortSignal.any([init.signal, timeoutSignal])
          : timeoutSignal;
        return fetch(input, { ...init, signal });
      },
    },
  });
  return cachedClient;
}

export async function loadAdminCredsFromSupabase(): Promise<SupabaseAdminCreds | null> {
  const client = getClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('admin_credentials')
      .select('salt, hash, updated_at')
      .eq('id', 'primary')
      .maybeSingle();
    if (error) {
      warnOnceThrottled(
        'Could not load admin credentials from Supabase (ensure supabase/schema.sql has been run).',
        error.message
      );
      return null;
    }
    if (!data?.salt || !data?.hash) return null;
    return {
      salt: String(data.salt),
      hash: String(data.hash),
      updatedAt: String(data.updated_at || new Date().toISOString()),
    };
  } catch (err) {
    warnOnceThrottled('Supabase admin credentials read failed.', err);
    return null;
  }
}

export async function syncAdminCredsToSupabase(creds: SupabaseAdminCreds): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  try {
    const { error } = await client.from('admin_credentials').upsert(
      {
        id: 'primary',
        salt: creds.salt,
        hash: creds.hash,
        updated_at: creds.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) {
      warnOnceThrottled('Could not save admin credentials to Supabase.', error.message);
      return false;
    }
    return true;
  } catch (err) {
    warnOnceThrottled('Supabase admin credentials write failed.', err);
    return false;
  }
}

export async function loadStateFromSupabase(): Promise<{
  state: SupabaseAttendanceState | null;
  ready: boolean;
}> {
  const client = getClient();
  if (!client) return { state: null, ready: false };

  try {
    const [settingsRes, studentsRes, detailsRes, sessionsRes, recordsRes] = await Promise.all([
      client.from('app_settings').select('*').eq('id', 'main').maybeSingle(),
      client.from('students').select('*').order('sort_order', { ascending: true }),
      client.from('student_private_details').select('*'),
      client.from('training_sessions').select('*').order('sort_order', { ascending: true }),
      client.from('attendance_records').select('*'),
    ]);

    const firstError =
      settingsRes.error ||
      studentsRes.error ||
      detailsRes.error ||
      sessionsRes.error ||
      recordsRes.error;

    if (firstError) {
      warnOnceThrottled(
        'Could not load attendance data from Supabase. Run supabase/schema.sql in your Supabase SQL Editor.',
        firstError.message
      );
      return { state: null, ready: false };
    }

    const sessionRows = sessionsRes.data ?? [];
    const studentRows = studentsRes.data ?? [];

    if (!settingsRes.data && sessionRows.length === 0 && studentRows.length === 0) {
      // Tables exist and are ready, just empty — caller can seed initial data.
      return { state: null, ready: true };
    }

    const memberDetails: Record<string, SupabaseMemberPrivateDetails> = {};
    for (const row of detailsRes.data ?? []) {
      memberDetails[String(row.student_id)] = {
        weight: String(row.weight ?? ''),
        age: String(row.age ?? ''),
        dateOfBirth: String(row.date_of_birth ?? ''),
      };
    }

    const students: SupabaseStudent[] = studentRows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      role: String(row.role ?? 'General'),
      email: String(row.email ?? ''),
      phone: String(row.phone ?? ''),
      joinedAt: String(row.joined_at ?? ''),
    }));

    const recordsBySession = new Map<string, Record<string, SupabaseAttendanceRecord>>();
    for (const row of recordsRes.data ?? []) {
      const sid = String(row.session_id);
      let map = recordsBySession.get(sid);
      if (!map) {
        map = {};
        recordsBySession.set(sid, map);
      }
      const status =
        row.status === 'present' || row.status === 'absent' || row.status === 'unmarked'
          ? row.status
          : 'unmarked';
      map[String(row.student_id)] = {
        status,
        timestamp: row.timestamp ? String(row.timestamp) : null,
        markedAt: row.marked_at ? String(row.marked_at) : null,
        trainingDate: row.training_date ? String(row.training_date) : null,
        codeDateTag: row.code_date_tag ? String(row.code_date_tag) : null,
        note: String(row.note ?? ''),
      };
    }

    const sessions: SupabaseTrainingSession[] = sessionRows.map((row) => {
      const sid = String(row.id);
      const records = recordsBySession.get(sid) ?? {};
      for (const s of students) {
        if (!records[s.id]) {
          records[s.id] = { status: 'unmarked', timestamp: null, note: '' };
        }
      }
      return {
        id: sid,
        title: String(row.title),
        date: String(row.date),
        startTime: String(row.start_time ?? '09:00'),
        endTime: String(row.end_time ?? '12:00'),
        location: String(row.location ?? ''),
        instructor: String(row.instructor ?? ''),
        locked: Boolean(row.locked),
        accessCode: String(row.access_code),
        requireAccessCode: row.require_access_code !== false,
        meetUrl: row.meet_url ? String(row.meet_url) : null,
        meetCode: row.meet_code ? String(row.meet_code) : null,
        records,
      };
    });

    return {
      ready: true,
      state: {
        schemaVersion: Number(settingsRes.data?.schema_version ?? 3),
        programName: String(settingsRes.data?.program_name ?? 'Friday Training Program'),
        cohort: String(settingsRes.data?.cohort ?? 'Cohort 2026'),
        students,
        memberDetails,
        sessions,
        updatedAt: String(settingsRes.data?.updated_at ?? new Date().toISOString()),
      },
    };
  } catch (err) {
    warnOnceThrottled('Supabase state read failed.', err);
    return { state: null, ready: false };
  }
}

export async function syncStateToSupabase(snapshot: SupabaseAttendanceState): Promise<boolean> {
  const client = getClient();
  if (!client) return false;

  try {
    // 1. Settings
    const settingsRes = await client.from('app_settings').upsert(
      {
        id: 'main',
        program_name: snapshot.programName,
        cohort: snapshot.cohort,
        schema_version: snapshot.schemaVersion ?? 3,
        updated_at: snapshot.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (settingsRes.error) {
      warnOnceThrottled('Could not sync settings to Supabase.', settingsRes.error.message);
      return false;
    }

    // 2. Students (upsert current, delete removed)
    const studentRows = snapshot.students.map((s, idx) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      phone: s.phone ?? '',
      joined_at: s.joinedAt,
      sort_order: idx,
    }));
    if (studentRows.length > 0) {
      const { error } = await client.from('students').upsert(studentRows, { onConflict: 'id' });
      if (error) {
        warnOnceThrottled('Could not sync students to Supabase.', error.message);
        return false;
      }
    }
    const existingStudentsRes = await client.from('students').select('id');
    if (!existingStudentsRes.error) {
      const keepIds = new Set(snapshot.students.map((s) => s.id));
      const removedIds = (existingStudentsRes.data ?? [])
        .map((r) => String(r.id))
        .filter((id) => !keepIds.has(id));
      if (removedIds.length > 0) {
        await client.from('students').delete().in('id', removedIds);
      }
    }

    // 3. Private member details
    const detailRows = snapshot.students.map((s) => {
      const priv = snapshot.memberDetails?.[s.id];
      return {
        student_id: s.id,
        weight: priv?.weight ?? '',
        age: priv?.age ?? '',
        date_of_birth: priv?.dateOfBirth ?? '',
      };
    });
    if (detailRows.length > 0) {
      const { error } = await client
        .from('student_private_details')
        .upsert(detailRows, { onConflict: 'student_id' });
      if (error) {
        warnOnceThrottled('Could not sync private details to Supabase.', error.message);
        return false;
      }
    }

    // 4. Training sessions (upsert current, delete removed)
    const sessionRows = snapshot.sessions.map((ses, idx) => ({
      id: ses.id,
      title: ses.title,
      date: ses.date,
      start_time: ses.startTime,
      end_time: ses.endTime,
      location: ses.location,
      instructor: ses.instructor,
      locked: ses.locked,
      access_code: ses.accessCode,
      require_access_code: ses.requireAccessCode,
      meet_url: ses.meetUrl ?? null,
      meet_code: ses.meetCode ?? null,
      sort_order: idx,
    }));
    if (sessionRows.length > 0) {
      const { error } = await client
        .from('training_sessions')
        .upsert(sessionRows, { onConflict: 'id' });
      if (error) {
        warnOnceThrottled('Could not sync sessions to Supabase.', error.message);
        return false;
      }
    }
    const existingSessionsRes = await client.from('training_sessions').select('id');
    if (!existingSessionsRes.error) {
      const keepIds = new Set(snapshot.sessions.map((s) => s.id));
      const removedIds = (existingSessionsRes.data ?? [])
        .map((r) => String(r.id))
        .filter((id) => !keepIds.has(id));
      if (removedIds.length > 0) {
        await client.from('training_sessions').delete().in('id', removedIds);
      }
    }

    // 5. Attendance records
    const validStudentIds = new Set(snapshot.students.map((s) => s.id));
    const recordRows: Array<Record<string, unknown>> = [];
    for (const ses of snapshot.sessions) {
      for (const [studentId, rec] of Object.entries(ses.records)) {
        if (!validStudentIds.has(studentId)) continue;
        recordRows.push({
          session_id: ses.id,
          student_id: studentId,
          status: rec.status,
          timestamp: rec.timestamp ?? null,
          marked_at: rec.markedAt ?? null,
          training_date: rec.trainingDate ?? null,
          code_date_tag: rec.codeDateTag ?? null,
          note: rec.note ?? '',
        });
      }
    }
    if (recordRows.length > 0) {
      const { error } = await client
        .from('attendance_records')
        .upsert(recordRows, { onConflict: 'session_id,student_id' });
      if (error) {
        warnOnceThrottled('Could not sync attendance records to Supabase.', error.message);
        return false;
      }
    }

    return true;
  } catch (err) {
    warnOnceThrottled('Supabase state sync failed.', err);
    return false;
  }
}
