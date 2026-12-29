import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type AttendanceStatus = 'present' | 'absent' | 'unmarked';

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
  accessCode: string;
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
  schemaVersion?: number;
  programName: string;
  cohort: string;
  students: Student[];
  memberDetails?: Record<string, MemberPrivateDetails>;
  sessions: TrainingSession[];
  updatedAt: string;
}

interface AdminCredentials {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface AppUser {
  id: string;
  name: string;
  nameKey: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface PublicAppUser {
  id: string;
  name: string;
  createdAt: string;
}

interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const ta = new Date(a.updatedAt || a.createdAt).getTime();
    const tb = new Date(b.updatedAt || b.createdAt).getTime();
    return tb - ta;
  });
}

// ---------------------------------------------------------------------------
// Supabase persistence helpers (self-contained — zero relative imports)
// ---------------------------------------------------------------------------
let cachedSupabaseClient: SupabaseClient | null = null;
let lastSupabaseWarnAt = 0;

function warnSupabaseThrottled(message: string, err?: unknown): void {
  const now = Date.now();
  if (now - lastSupabaseWarnAt < 30_000) return;
  lastSupabaseWarnAt = now;
  if (err) console.warn(message, err);
  else console.warn(message);
}

function isSupabaseConfigured(): boolean {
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

function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedSupabaseClient) return cachedSupabaseClient;
  const url = process.env.SUPABASE_URL!.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  cachedSupabaseClient = createClient(url, key, {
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
  return cachedSupabaseClient;
}

async function loadAdminCredsFromSupabase(): Promise<AdminCredentials | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('admin_credentials')
      .select('salt, hash, updated_at')
      .eq('id', 'primary')
      .maybeSingle();
    if (error) {
      warnSupabaseThrottled(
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
    warnSupabaseThrottled('Supabase admin credentials read failed.', err);
    return null;
  }
}

async function syncAdminCredsToSupabase(creds: AdminCredentials): Promise<boolean> {
  const client = getSupabaseClient();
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
      warnSupabaseThrottled('Could not save admin credentials to Supabase.', error.message);
      return false;
    }
    return true;
  } catch (err) {
    warnSupabaseThrottled('Supabase admin credentials write failed.', err);
    return false;
  }
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  if (code === '42703' || code === 'PGRST204' || code === 'PGRST205' || code === '42P01') {
    return true;
  }
  const msg = String(err.message ?? '').toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the') ||
    msg.includes('schema cache')
  );
}

async function loadUsersFromSupabase(): Promise<{
  users: AppUser[];
  ready: boolean;
  missingTable: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { users: [], ready: false, missingTable: false };
  try {
    const { data, error } = await client
      .from('app_users')
      .select('id, name, name_key, salt, hash, created_at')
      .order('created_at', { ascending: true });
    if (error) {
      if (isMissingSchemaError(error)) {
        warnSupabaseThrottled(
          'app_users table is missing in Supabase. Run supabase/migrations/20261223_app_users.sql in Supabase SQL Editor.'
        );
        return { users: [], ready: false, missingTable: true };
      }
      warnSupabaseThrottled('Could not load user accounts from Supabase.', error.message);
      return { users: [], ready: false, missingTable: false };
    }
    const users: AppUser[] = (data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      nameKey: String(row.name_key),
      salt: String(row.salt),
      hash: String(row.hash),
      createdAt: String(row.created_at || new Date().toISOString()),
    }));
    return { users, ready: true, missingTable: false };
  } catch (err) {
    warnSupabaseThrottled('Supabase user accounts read failed.', err);
    return { users: [], ready: false, missingTable: false };
  }
}

async function upsertUserToSupabase(user: AppUser): Promise<{
  ok: boolean;
  duplicate?: boolean;
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from('app_users').insert({
      id: user.id,
      name: user.name,
      name_key: user.nameKey,
      salt: user.salt,
      hash: user.hash,
      created_at: user.createdAt,
    });
    if (error) {
      if (String(error.code ?? '') === '23505') {
        return { ok: false, duplicate: true };
      }
      if (isMissingSchemaError(error)) {
        warnSupabaseThrottled(
          'app_users table is missing in Supabase. Run supabase/migrations/20261223_app_users.sql in Supabase SQL Editor.'
        );
        return { ok: false, missingTable: true };
      }
      warnSupabaseThrottled('Could not save user account to Supabase.', error.message);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    warnSupabaseThrottled('Supabase user account write failed.', err);
    return { ok: false };
  }
}

async function loadAnnouncementsFromSupabase(): Promise<{
  items: Announcement[];
  ready: boolean;
  missingTable: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { items: [], ready: false, missingTable: false };
  try {
    const { data, error } = await client
      .from('announcements')
      .select('id, title, body, pinned, created_at, updated_at');
    if (error) {
      if (isMissingSchemaError(error)) {
        warnSupabaseThrottled(
          'announcements table is missing in Supabase. Run supabase/migrations/20261228_announcements.sql in Supabase SQL Editor.'
        );
        return { items: [], ready: false, missingTable: true };
      }
      warnSupabaseThrottled('Could not load announcements from Supabase.', error.message);
      return { items: [], ready: false, missingTable: false };
    }
    const items: Announcement[] = (data ?? []).map((row) => ({
      id: String(row.id),
      title: String(row.title),
      body: String(row.body ?? ''),
      pinned: Boolean(row.pinned),
      createdAt: String(row.created_at || new Date().toISOString()),
      updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
    }));
    return { items: sortAnnouncements(items), ready: true, missingTable: false };
  } catch (err) {
    warnSupabaseThrottled('Supabase announcements read failed.', err);
    return { items: [], ready: false, missingTable: false };
  }
}

async function upsertAnnouncementToSupabase(item: Announcement): Promise<{
  ok: boolean;
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from('announcements').upsert(
      {
        id: item.id,
        title: item.title,
        body: item.body,
        pinned: item.pinned,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) {
      if (isMissingSchemaError(error)) {
        warnSupabaseThrottled(
          'announcements table is missing in Supabase. Run supabase/migrations/20261228_announcements.sql in Supabase SQL Editor.'
        );
        return { ok: false, missingTable: true };
      }
      warnSupabaseThrottled('Could not save announcement to Supabase.', error.message);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    warnSupabaseThrottled('Supabase announcement write failed.', err);
    return { ok: false };
  }
}

async function deleteAnnouncementFromSupabase(id: string): Promise<{
  ok: boolean;
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from('announcements').delete().eq('id', id);
    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: false, missingTable: true };
      }
      warnSupabaseThrottled('Could not delete announcement from Supabase.', error.message);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    warnSupabaseThrottled('Supabase announcement delete failed.', err);
    return { ok: false };
  }
}

async function loadStateFromSupabase(): Promise<{
  state: AttendanceState | null;
  ready: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { state: null, ready: false };

  try {
    const [settingsRes, studentsRes, detailsRes, sessionsRes, recordsRes, logsRes] =
      await Promise.all([
        client.from('app_settings').select('*').eq('id', 'main').maybeSingle(),
        client.from('students').select('*').order('sort_order', { ascending: true }),
        client.from('student_private_details').select('*'),
        client.from('training_sessions').select('*').order('sort_order', { ascending: true }),
        client.from('attendance_records').select('*'),
        client.from('student_progress_logs').select('*').order('date', { ascending: false }),
      ]);

    const firstError =
      settingsRes.error ||
      studentsRes.error ||
      detailsRes.error ||
      sessionsRes.error ||
      recordsRes.error;

    if (firstError) {
      warnSupabaseThrottled(
        'Could not load attendance data from Supabase. Run supabase/schema.sql in your Supabase SQL Editor.',
        firstError.message
      );
      return { state: null, ready: false };
    }

    const sessionRows = sessionsRes.data ?? [];
    const studentRows = studentsRes.data ?? [];

    if (!settingsRes.data && sessionRows.length === 0 && studentRows.length === 0) {
      return { state: null, ready: true };
    }

    const logsByStudent = new Map<string, ProgressLogEntry[]>();
    if (!logsRes.error && Array.isArray(logsRes.data)) {
      for (const row of logsRes.data) {
        const sid = String(row.student_id);
        let list = logsByStudent.get(sid);
        if (!list) {
          list = [];
          logsByStudent.set(sid, list);
        }
        list.push({
          id: String(row.id),
          date: String(row.date ?? ''),
          weight: String(row.weight ?? ''),
          note: String(row.note ?? ''),
          createdAt: String(row.created_at ?? new Date().toISOString()),
        });
      }
    } else if (logsRes.error && !isMissingSchemaError(logsRes.error)) {
      warnSupabaseThrottled('Could not load student progress logs from Supabase.', logsRes.error.message);
    }

    const memberDetails: Record<string, MemberPrivateDetails> = {};
    for (const row of detailsRes.data ?? []) {
      const sid = String(row.student_id);
      memberDetails[sid] = {
        weight: String(row.weight ?? ''),
        age: String(row.age ?? ''),
        dateOfBirth: String(row.date_of_birth ?? ''),
        progressLogs: logsByStudent.get(sid) ?? [],
      };
    }
    for (const [sid, logs] of logsByStudent.entries()) {
      if (!memberDetails[sid]) {
        memberDetails[sid] = { weight: '', age: '', dateOfBirth: '', progressLogs: logs };
      }
    }

    const students: Student[] = studentRows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      role: String(row.role ?? 'General'),
      email: String(row.email ?? ''),
      phone: String(row.phone ?? ''),
      joinedAt: String(row.joined_at ?? ''),
      archived: Boolean(row.archived),
      archivedAt: row.archived_at ? String(row.archived_at) : null,
    }));

    const recordsBySession = new Map<string, Record<string, AttendanceRecord>>();
    for (const row of recordsRes.data ?? []) {
      const sid = String(row.session_id);
      let map = recordsBySession.get(sid);
      if (!map) {
        map = {};
        recordsBySession.set(sid, map);
      }
      const status: AttendanceStatus =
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

    const sessions: TrainingSession[] = sessionRows.map((row) => {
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
        topic: String(row.topic ?? ''),
        notes: String(row.notes ?? ''),
        resourceUrl: row.resource_url ? String(row.resource_url) : null,
        recordingUrl: row.recording_url ? String(row.recording_url) : null,
        archived: Boolean(row.archived),
        archivedAt: row.archived_at ? String(row.archived_at) : null,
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
    warnSupabaseThrottled('Supabase state read failed.', err);
    return { state: null, ready: false };
  }
}

async function syncStateToSupabase(snapshot: AttendanceState): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  try {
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
      warnSupabaseThrottled('Could not sync settings to Supabase.', settingsRes.error.message);
      return false;
    }

    const studentRows = snapshot.students.map((s, idx) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      phone: s.phone ?? '',
      joined_at: s.joinedAt,
      archived: Boolean(s.archived),
      archived_at: s.archivedAt ?? null,
      sort_order: idx,
    }));
    if (studentRows.length > 0) {
      let { error } = await client.from('students').upsert(studentRows, { onConflict: 'id' });
      if (error && isMissingSchemaError(error)) {
        const legacyRows = studentRows.map(({ archived: _a, archived_at: _aa, ...rest }) => rest);
        const retry = await client.from('students').upsert(legacyRows, { onConflict: 'id' });
        error = retry.error;
      }
      if (error) {
        warnSupabaseThrottled('Could not sync students to Supabase.', error.message);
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
        warnSupabaseThrottled('Could not sync private details to Supabase.', error.message);
        return false;
      }
    }

    const validStudentIds = new Set(snapshot.students.map((s) => s.id));

    const logRows: Array<Record<string, unknown>> = [];
    for (const s of snapshot.students) {
      const logs = snapshot.memberDetails?.[s.id]?.progressLogs ?? [];
      for (const entry of logs) {
        logRows.push({
          id: entry.id,
          student_id: s.id,
          date: entry.date,
          weight: entry.weight ?? '',
          note: entry.note ?? '',
          created_at: entry.createdAt,
        });
      }
    }
    const existingLogsRes = await client.from('student_progress_logs').select('id');
    if (!existingLogsRes.error) {
      if (logRows.length > 0) {
        const { error } = await client
          .from('student_progress_logs')
          .upsert(logRows, { onConflict: 'id' });
        if (error && !isMissingSchemaError(error)) {
          warnSupabaseThrottled('Could not sync progress logs to Supabase.', error.message);
        }
      }
      const keepLogIds = new Set(logRows.map((r) => String(r.id)));
      const removedLogIds = (existingLogsRes.data ?? [])
        .map((r) => String(r.id))
        .filter((id) => !keepLogIds.has(id));
      if (removedLogIds.length > 0) {
        await client.from('student_progress_logs').delete().in('id', removedLogIds);
      }
    } else if (!isMissingSchemaError(existingLogsRes.error)) {
      warnSupabaseThrottled('Could not inspect progress logs in Supabase.', existingLogsRes.error.message);
    }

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
      topic: ses.topic ?? '',
      notes: ses.notes ?? '',
      resource_url: ses.resourceUrl ?? null,
      recording_url: ses.recordingUrl ?? null,
      archived: Boolean(ses.archived),
      archived_at: ses.archivedAt ?? null,
      sort_order: idx,
    }));
    if (sessionRows.length > 0) {
      let { error } = await client
        .from('training_sessions')
        .upsert(sessionRows, { onConflict: 'id' });
      if (error && isMissingSchemaError(error)) {
        const legacySessions = sessionRows.map(
          ({
            topic: _t,
            notes: _n,
            resource_url: _ru,
            recording_url: _rec,
            archived: _a,
            archived_at: _aa,
            ...rest
          }) => rest
        );
        const retry = await client
          .from('training_sessions')
          .upsert(legacySessions, { onConflict: 'id' });
        error = retry.error;
      }
      if (error) {
        warnSupabaseThrottled('Could not sync sessions to Supabase.', error.message);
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
        warnSupabaseThrottled('Could not sync attendance records to Supabase.', error.message);
        return false;
      }
    }

    return true;
  } catch (err) {
    warnSupabaseThrottled('Supabase state sync failed.', err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Core helpers & defaults
// ---------------------------------------------------------------------------
const VALID_STATUSES: ReadonlySet<string> = new Set(['present', 'absent', 'unmarked']);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'attendance.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const USER_FILE = path.join(DATA_DIR, 'users.json');
const ANNOUNCEMENTS_FILE = path.join(DATA_DIR, 'announcements.json');
const ADMIN_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const USER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];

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

function deriveTokenSecret(creds: AdminCredentials): string {
  const extra = process.env.ADMIN_TOKEN_SECRET?.trim() ?? '';
  return `${creds.hash}:${creds.salt}:${extra}`;
}

function createAdminToken(creds: AdminCredentials): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ iat: now, exp: now + ADMIN_TOKEN_TTL_MS, v: 1 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', deriveTokenSecret(creds))
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string, creds: AdminCredentials | null): boolean {
  if (!token || !creds) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', deriveTokenSecret(creds))
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || a.length === 0) return false;
  if (!crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    return typeof parsed.exp === 'number' && Date.now() <= parsed.exp;
  } catch {
    return false;
  }
}

function normalizeUserNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function toPublicUser(user: AppUser): PublicAppUser {
  return {
    id: user.id,
    name: user.name,
    createdAt: user.createdAt,
  };
}

function deriveUserTokenSecret(user: AppUser): string {
  const extra = process.env.USER_TOKEN_SECRET?.trim() || process.env.ADMIN_TOKEN_SECRET?.trim() || '';
  return `${user.id}:${user.hash}:${user.salt}:${extra}`;
}

function createUserToken(user: AppUser): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, iat: now, exp: now + USER_TOKEN_TTL_MS, v: 1 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', deriveUserTokenSecret(user))
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserToken(token: string, usersList: AppUser[]): AppUser | null {
  if (!token || usersList.length === 0) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  let parsed: { uid?: string; exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
  } catch {
    return null;
  }
  if (!parsed.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
    return null;
  }
  const user = usersList.find((u) => u.id === parsed.uid);
  if (!user) return null;

  const expectedSig = crypto
    .createHmac('sha256', deriveUserTokenSecret(user))
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || a.length === 0) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;

  return user;
}

function parseValidTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateOffset(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return formatYMD(date);
}

function isoAtTime(daysOffset: number, hours: number, minutes: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function isoForDateAtTime(ymd: string, hours: number, minutes: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hours, minutes, 0, 0);
  return dt.toISOString();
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

function getFridaysOfMonth(
  year: number,
  monthZeroIndexed: number
): { weekNumber: number; title: string; date: string; monthLabel: string }[] {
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

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeOptionalUrl(value: unknown): string | null | undefined | 'INVALID' {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return 'INVALID';
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) return 'INVALID';
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return 'INVALID';
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'INVALID';
    if (!parsed.hostname || !parsed.hostname.includes('.')) return 'INVALID';
    return parsed.toString();
  } catch {
    return 'INVALID';
  }
}

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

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

export interface CreateAttendanceAppOptions {
  serverless?: boolean;
}

export function createAttendanceApp(options: CreateAttendanceAppOptions = {}) {
  const serverless = Boolean(options.serverless);

  const loadLocalAdminCreds = (): AdminCredentials | null => {
    const envPin = process.env.ADMIN_PASSCODE?.trim();
    if (envPin && envPin.length >= 4) {
      const { salt, hash } = hashPasscode(envPin);
      return { salt, hash, updatedAt: new Date().toISOString() };
    }
    if (serverless) return null;
    try {
      if (fs.existsSync(ADMIN_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf-8')) as AdminCredentials;
        if (parsed.salt && parsed.hash) return parsed;
      }
    } catch (err) {
      console.warn('Could not read admin credentials file.', err);
    }
    return null;
  };

  const loadLocalUsers = (): AppUser[] => {
    if (serverless) return [];
    try {
      if (fs.existsSync(USER_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(USER_FILE, 'utf-8')) as AppUser[];
        if (Array.isArray(parsed)) {
          return parsed.filter((u) => u && u.id && u.name && u.nameKey && u.salt && u.hash);
        }
      }
    } catch (err) {
      console.warn('Could not read local users file.', err);
    }
    return [];
  };

  const loadLocalAnnouncements = (): Announcement[] => {
    if (serverless) return [];
    try {
      if (fs.existsSync(ANNOUNCEMENTS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ANNOUNCEMENTS_FILE, 'utf-8')) as Announcement[];
        if (Array.isArray(parsed)) {
          return sortAnnouncements(parsed.filter((a) => a && a.id && a.title));
        }
      }
    } catch (err) {
      console.warn('Could not read local announcements file.', err);
    }
    return [];
  };

  let adminCreds: AdminCredentials | null = loadLocalAdminCreds();
  let users: AppUser[] = loadLocalUsers();
  let announcements: Announcement[] = loadLocalAnnouncements();
  const revokedTokens = new Set<string>();
  const revokedUserTokens = new Set<string>();
  const loginAttempts = new Map<string, AttemptRecord>();

  let supabaseWriteQueue: Promise<unknown> = Promise.resolve();

  const queueSupabaseStateSync = (snapshot: AttendanceState): void => {
    if (!isSupabaseConfigured()) return;
    const cloned = JSON.parse(JSON.stringify(snapshot)) as AttendanceState;
    supabaseWriteQueue = supabaseWriteQueue
      .then(() => syncStateToSupabase(cloned))
      .catch((err) => {
        console.warn('Supabase background sync error:', err);
      });
  };

  const saveStateToDisk = (next: AttendanceState): void => {
    if (serverless) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
      fs.renameSync(tmpFile, DATA_FILE);
    } catch (err) {
      console.error('Failed to persist attendance state to disk:', err);
    }
  };

  const saveState = (next: AttendanceState, syncRemote = true): void => {
    saveStateToDisk(next);
    if (syncRemote && !serverless) {
      queueSupabaseStateSync(next);
    }
  };

  const saveAdminCreds = async (creds: AdminCredentials): Promise<void> => {
    if (!serverless) {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmpFile = `${ADMIN_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(creds, null, 2), 'utf-8');
        fs.renameSync(tmpFile, ADMIN_FILE);
      } catch (err) {
        console.error('Failed to persist admin credentials to disk:', err);
      }
    }
    if (isSupabaseConfigured()) {
      if (serverless) {
        await syncAdminCredsToSupabase(creds);
      } else {
        void syncAdminCredsToSupabase(creds);
      }
    }
  };

  const saveUsersToDisk = (list: AppUser[]): void => {
    if (serverless) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${USER_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf-8');
      fs.renameSync(tmpFile, USER_FILE);
    } catch (err) {
      console.error('Failed to persist user accounts to disk:', err);
    }
  };

  const saveAnnouncementsToDisk = (list: Announcement[]): void => {
    if (serverless) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${ANNOUNCEMENTS_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf-8');
      fs.renameSync(tmpFile, ANNOUNCEMENTS_FILE);
    } catch (err) {
      console.error('Failed to persist announcements to disk:', err);
    }
  };

  const loadInitialState = (): AttendanceState => {
    if (!serverless) {
      try {
        if (fs.existsSync(DATA_FILE)) {
          const raw = fs.readFileSync(DATA_FILE, 'utf-8');
          const parsed = JSON.parse(raw) as AttendanceState;
          if (Array.isArray(parsed.students) && Array.isArray(parsed.sessions)) {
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
              if (
                typeof ses.accessCode !== 'string' ||
                !ses.accessCode.trim() ||
                !ses.accessCode.includes('-')
              ) {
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
    }
    const seed = buildSeedState();
    saveState(seed, !serverless);
    return seed;
  };

  let state: AttendanceState = loadInitialState();
  const clients = new Set<Response>();

  const getPublicState = (): Omit<AttendanceState, 'sessions' | 'memberDetails'> & {
    sessions: Omit<TrainingSession, 'accessCode'>[];
  } => ({
    schemaVersion: state.schemaVersion,
    programName: state.programName,
    cohort: state.cohort,
    students: state.students.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      email: s.email,
      phone: s.phone ?? '',
      joinedAt: s.joinedAt,
      archived: Boolean(s.archived),
      archivedAt: s.archivedAt ?? null,
    })),
    updatedAt: state.updatedAt,
    sessions: state.sessions.map(({ accessCode: _omit, ...rest }) => ({
      ...rest,
      topic: rest.topic ?? '',
      notes: rest.notes ?? '',
      resourceUrl: rest.resourceUrl ?? null,
      recordingUrl: rest.recordingUrl ?? null,
      archived: Boolean(rest.archived),
      archivedAt: rest.archivedAt ?? null,
    })),
  });

  const getMemberDetailsMap = (): Record<string, MemberPrivateDetails> => state.memberDetails ?? {};

  const getSessionCodes = (): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const s of state.sessions) {
      map[s.id] = s.accessCode;
    }
    return map;
  };

  const broadcastEvent = (eventName: string, payload: unknown): void => {
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      try {
        res.write(serialized);
      } catch {
        clients.delete(res);
      }
    }
  };

  const commitState = async (): Promise<void> => {
    state.updatedAt = new Date().toISOString();
    saveState(state, !serverless);
    if (serverless && isSupabaseConfigured()) {
      await syncStateToSupabase(state);
    }
    broadcastEvent('state', { state: getPublicState(), viewers: clients.size });
  };

  const hydrateFromSupabase = async (): Promise<void> => {
    if (!isSupabaseConfigured()) {
      if (!serverless) {
        console.log(
          'Supabase not configured yet — using local file storage until SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.'
        );
      }
      return;
    }

    try {
      const hasEnvPin = Boolean(
        process.env.ADMIN_PASSCODE?.trim() && process.env.ADMIN_PASSCODE.trim().length >= 4
      );
      if (!hasEnvPin) {
        const remoteCreds = await loadAdminCredsFromSupabase();
        if (remoteCreds) {
          adminCreds = remoteCreds;
        } else if (adminCreds && !serverless) {
          await syncAdminCredsToSupabase(adminCreds);
        }
      }

      const remoteUsers = await loadUsersFromSupabase();
      if (remoteUsers.ready) {
        if (remoteUsers.users.length > 0) {
          users = remoteUsers.users;
          saveUsersToDisk(users);
        } else if (users.length > 0 && !serverless) {
          for (const localUser of users) {
            await upsertUserToSupabase(localUser);
          }
        } else if (serverless) {
          users = [];
        }
      }

      const remoteNotices = await loadAnnouncementsFromSupabase();
      if (remoteNotices.ready) {
        if (remoteNotices.items.length > 0) {
          announcements = remoteNotices.items;
          saveAnnouncementsToDisk(announcements);
          if (!serverless) {
            broadcastEvent('announcements', { announcements });
          }
        } else if (announcements.length > 0 && !serverless) {
          for (const localItem of announcements) {
            await upsertAnnouncementToSupabase(localItem);
          }
        } else if (serverless) {
          announcements = [];
        }
      }

      const remote = await loadStateFromSupabase();
      if (remote.state) {
        state = remote.state;
        saveStateToDisk(state);
        if (!serverless) {
          broadcastEvent('state', { state: getPublicState(), viewers: clients.size });
          console.log('Loaded Record Secure attendance data from Supabase.');
        }
      } else if (remote.ready) {
        const ok = await syncStateToSupabase(state);
        if (ok && !serverless) {
          console.log('Initialized empty Supabase tables with Record Secure attendance data.');
        }
      }
    } catch (err) {
      console.warn('Supabase hydration failed — continuing with current state:', err);
    }
  };

  const getClientKey = (req: Request, scope: string): string => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'local';
    return `${scope}:${ip}`;
  };

  const isRateLimited = (key: string): boolean => {
    const rec = loginAttempts.get(key);
    if (!rec) return false;
    if (Date.now() > rec.resetAt) {
      loginAttempts.delete(key);
      return false;
    }
    return rec.count >= RATE_LIMIT_MAX;
  };

  const recordLoginFailure = (key: string): void => {
    const now = Date.now();
    const rec = loginAttempts.get(key);
    if (!rec || now > rec.resetAt) {
      loginAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    } else {
      rec.count += 1;
    }
  };

  const clearLoginFailures = (key: string): void => {
    loginAttempts.delete(key);
  };

  const extractBearerToken = (req: Request): string => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return '';
    return header.slice(7).trim();
  };

  const isAdminAuthenticated = (req: Request): boolean => {
    const token = extractBearerToken(req);
    if (!token || revokedTokens.has(token)) return false;
    return verifyAdminToken(token, adminCreds);
  };

  const getAuthenticatedUser = (req: Request): PublicAppUser | null => {
    const token = extractBearerToken(req);
    if (!token || revokedUserTokens.has(token)) return null;
    const matched = verifyUserToken(token, users);
    return matched ? toPublicUser(matched) : null;
  };

  const requireAdmin = (req: Request, res: Response, next: () => void): void => {
    if (!adminCreds) {
      res.status(403).json({
        error: 'Admin Portal is not set up yet. Open the Admin tab to create an admin passcode.',
      });
      return;
    }
    if (!isAdminAuthenticated(req)) {
      res.status(401).json({ error: 'Admin sign-in required for this action.' });
      return;
    }
    next();
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  if (serverless) {
    app.use('/api', async (req, _res, next) => {
      if (req.path === '/health' || req.path === '/keepalive') {
        next();
        return;
      }
      try {
        await hydrateFromSupabase();
      } catch (err) {
        console.warn('Serverless hydration skipped:', err);
      }
      next();
    });
  }

  let lastKeepAliveResult: {
    atMs: number;
    dbReachable: boolean;
    checkedAt: string;
  } | null = null;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      viewers: clients.size,
      storage: isSupabaseConfigured() ? 'supabase' : 'local',
    });
  });

  app.get('/api/keepalive', async (_req, res) => {
    const client = getSupabaseClient();
    const nowMs = Date.now();
    const checkedAt = new Date(nowMs).toISOString();

    if (!client) {
      res.json({
        ok: true,
        storage: 'local',
        dbReachable: false,
        checkedAt,
      });
      return;
    }

    if (lastKeepAliveResult && nowMs - lastKeepAliveResult.atMs < 30_000) {
      res.json({
        ok: true,
        storage: 'supabase',
        dbReachable: lastKeepAliveResult.dbReachable,
        checkedAt: lastKeepAliveResult.checkedAt,
        cached: true,
      });
      return;
    }

    try {
      const { error } = await client
        .from('app_settings')
        .select('id')
        .eq('id', 'main')
        .maybeSingle();

      const dbReachable = !error;
      lastKeepAliveResult = { atMs: nowMs, dbReachable, checkedAt };

      if (error) {
        warnSupabaseThrottled('Supabase keep-alive query failed.', error.message);
        res.status(503).json({
          ok: false,
          storage: 'supabase',
          dbReachable: false,
          checkedAt,
        });
        return;
      }

      res.json({
        ok: true,
        storage: 'supabase',
        dbReachable: true,
        checkedAt,
      });
    } catch (err) {
      warnSupabaseThrottled('Supabase keep-alive request threw an error.', err);
      lastKeepAliveResult = { atMs: nowMs, dbReachable: false, checkedAt };
      res.status(503).json({
        ok: false,
        storage: 'supabase',
        dbReachable: false,
        checkedAt,
      });
    }
  });

  app.get('/api/state', (_req, res) => {
    res.json({ state: getPublicState(), viewers: Math.max(1, clients.size) });
  });

  app.get('/api/announcements', (_req, res) => {
    res.json({ announcements: sortAnnouncements(announcements) });
  });

  app.post('/api/announcements', requireAdmin, async (req: Request, res: Response) => {
    const title = sanitizeString(req.body?.title, 100);
    const body = sanitizeString(req.body?.body, 800);
    const pinned = Boolean(req.body?.pinned);

    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter a short notice title (at least 2 characters).' });
      return;
    }

    const now = new Date().toISOString();
    const item: Announcement = {
      id: `ann-${crypto.randomUUID().slice(0, 12)}`,
      title,
      body,
      pinned,
      createdAt: now,
      updatedAt: now,
    };

    if (isSupabaseConfigured()) {
      const remote = await upsertAnnouncementToSupabase(item);
      if (!remote.ok && serverless) {
        res.status(remote.missingTable ? 503 : 500).json({
          error: remote.missingTable
            ? 'Notice Board table is not set up in Supabase yet. Run the announcements SQL snippet in Supabase SQL Editor.'
            : 'Could not save notice to Supabase. Please try again.',
        });
        return;
      }
    }

    announcements = sortAnnouncements([item, ...announcements]);
    saveAnnouncementsToDisk(announcements);
    broadcastEvent('announcements', { announcements });
    res.status(201).json({ announcement: item, announcements });
  });

  app.patch('/api/announcements/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    const idx = announcements.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Notice not found.' });
      return;
    }

    const existing = announcements[idx];
    const nextTitle =
      req.body?.title !== undefined ? sanitizeString(req.body.title, 100) : existing.title;
    const nextBody =
      req.body?.body !== undefined ? sanitizeString(req.body.body, 800) : existing.body;
    const nextPinned =
      req.body?.pinned !== undefined ? Boolean(req.body.pinned) : existing.pinned;

    if (nextTitle.length < 2) {
      res.status(400).json({ error: 'Please enter a short notice title (at least 2 characters).' });
      return;
    }

    const updated: Announcement = {
      ...existing,
      title: nextTitle,
      body: nextBody,
      pinned: nextPinned,
      updatedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      const remote = await upsertAnnouncementToSupabase(updated);
      if (!remote.ok && serverless) {
        res.status(remote.missingTable ? 503 : 500).json({
          error: remote.missingTable
            ? 'Notice Board table is not set up in Supabase yet. Run the announcements SQL snippet in Supabase SQL Editor.'
            : 'Could not update notice in Supabase. Please try again.',
        });
        return;
      }
    }

    announcements = sortAnnouncements(
      announcements.map((a) => (a.id === id ? updated : a))
    );
    saveAnnouncementsToDisk(announcements);
    broadcastEvent('announcements', { announcements });
    res.json({ announcement: updated, announcements });
  });

  app.delete('/api/announcements/:id', requireAdmin, async (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    const exists = announcements.some((a) => a.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Notice not found.' });
      return;
    }

    if (isSupabaseConfigured()) {
      const remote = await deleteAnnouncementFromSupabase(id);
      if (!remote.ok && serverless) {
        res.status(remote.missingTable ? 503 : 500).json({
          error: remote.missingTable
            ? 'Notice Board table is not set up in Supabase yet. Run the announcements SQL snippet in Supabase SQL Editor.'
            : 'Could not delete notice from Supabase. Please try again.',
        });
        return;
      }
    }

    announcements = announcements.filter((a) => a.id !== id);
    saveAnnouncementsToDisk(announcements);
    broadcastEvent('announcements', { announcements });
    res.json({ ok: true, announcements });
  });

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    if (serverless) {
      res.write('retry: 12000\n');
      res.write(
        `event: init\ndata: ${JSON.stringify({ state: getPublicState(), viewers: 1 })}\n\n`
      );
      res.end();
      return;
    }

    clients.add(res);
    res.write(
      `event: init\ndata: ${JSON.stringify({ state: getPublicState(), viewers: clients.size })}\n\n`
    );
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

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const currentUser = getAuthenticatedUser(req);
    res.json({
      hasUsers: users.length > 0,
      authenticated: Boolean(currentUser),
      user: currentUser,
    });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const limitKey = getClientKey(req, 'user-register');
    if (isRateLimited(limitKey)) {
      res
        .status(429)
        .json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }

    const name = sanitizeString(req.body?.name, 60);
    const password = sanitizeString(req.body?.password, 100);
    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const nameKey = normalizeUserNameKey(name);
    if (users.some((u) => u.nameKey === nameKey)) {
      res.status(409).json({
        error: 'An account with that name already exists. Please sign in instead.',
      });
      return;
    }

    const { salt, hash } = hashPasscode(password);
    const newUser: AppUser = {
      id: `usr-${crypto.randomUUID()}`,
      name,
      nameKey,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      const savedRemote = await upsertUserToSupabase(newUser);
      if (savedRemote.duplicate) {
        res.status(409).json({
          error: 'An account with that name already exists. Please sign in instead.',
        });
        return;
      }
      if (!savedRemote.ok && serverless) {
        res.status(savedRemote.missingTable ? 503 : 500).json({
          error: savedRemote.missingTable
            ? 'User accounts table is not set up in Supabase yet. Run the SQL snippet in Supabase SQL Editor first.'
            : 'Could not save your account to Supabase. Please try again.',
        });
        return;
      }
    }

    users.push(newUser);
    saveUsersToDisk(users);
    clearLoginFailures(limitKey);

    const token = createUserToken(newUser);
    res.status(201).json({
      token,
      hasUsers: true,
      authenticated: true,
      user: toPublicUser(newUser),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const limitKey = getClientKey(req, 'user-login');
    if (isRateLimited(limitKey)) {
      res
        .status(429)
        .json({ error: 'Too many failed attempts. Please wait a few minutes and try again.' });
      return;
    }

    const name = sanitizeString(req.body?.name, 60);
    const password = sanitizeString(req.body?.password, 100);
    if (!name || !password) {
      res.status(400).json({ error: 'Please enter both your name and password.' });
      return;
    }

    const nameKey = normalizeUserNameKey(name);
    const matched = users.find((u) => u.nameKey === nameKey);
    if (!matched || !verifyPasscode(password, { salt: matched.salt, hash: matched.hash, updatedAt: matched.createdAt })) {
      recordLoginFailure(limitKey);
      res.status(401).json({ error: 'Incorrect name or password.' });
      return;
    }

    clearLoginFailures(limitKey);
    const token = createUserToken(matched);
    res.json({
      token,
      hasUsers: true,
      authenticated: true,
      user: toPublicUser(matched),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) revokedUserTokens.add(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const authenticated = Boolean(adminCreds) && isAdminAuthenticated(req);
    res.json({
      isConfigured: Boolean(adminCreds),
      authenticated,
      codes: authenticated ? getSessionCodes() : undefined,
      memberDetails: authenticated ? getMemberDetailsMap() : undefined,
    });
  });

  app.post('/api/admin/setup', async (req: Request, res: Response) => {
    if (adminCreds) {
      res.status(409).json({
        error: 'Admin passcode is already configured. Please sign in instead.',
      });
      return;
    }
    const passcode = sanitizeString(req.body?.passcode, 100);
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPasscode(passcode);
    adminCreds = { salt, hash, updatedAt: new Date().toISOString() };
    await saveAdminCreds(adminCreds);

    const token = createAdminToken(adminCreds);
    res.status(201).json({
      token,
      isConfigured: true,
      authenticated: true,
      codes: getSessionCodes(),
      memberDetails: getMemberDetailsMap(),
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    if (!adminCreds) {
      res.status(400).json({ error: 'No admin passcode configured yet. Set one up first.' });
      return;
    }
    const limitKey = getClientKey(req, 'admin-login');
    if (isRateLimited(limitKey)) {
      res
        .status(429)
        .json({ error: 'Too many failed attempts. Please wait a few minutes and try again.' });
      return;
    }
    const passcode = sanitizeString(req.body?.passcode, 100);
    if (!verifyPasscode(passcode, adminCreds)) {
      recordLoginFailure(limitKey);
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    clearLoginFailures(limitKey);
    const token = createAdminToken(adminCreds);
    res.json({
      token,
      isConfigured: true,
      authenticated: true,
      codes: getSessionCodes(),
      memberDetails: getMemberDetailsMap(),
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) revokedTokens.add(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/codes', requireAdmin, (_req: Request, res: Response) => {
    res.json({ codes: getSessionCodes() });
  });

  app.get('/api/admin/member-details', requireAdmin, (_req: Request, res: Response) => {
    res.json({ memberDetails: getMemberDetailsMap() });
  });

  app.post('/api/admin/change-passcode', requireAdmin, async (req: Request, res: Response) => {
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
    await saveAdminCreds(adminCreds);
    res.json({ ok: true });
  });

  app.patch('/api/program', requireAdmin, async (req: Request, res: Response) => {
    const programName = sanitizeString(req.body?.programName, 80);
    const cohort = sanitizeString(req.body?.cohort, 40);
    if (programName) state.programName = programName;
    if (cohort) state.cohort = cohort;
    await commitState();
    res.json({ state: getPublicState() });
  });

  app.post('/api/students', requireAdmin, async (req: Request, res: Response) => {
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
      progressLogs: [],
    };

    for (const session of state.sessions) {
      session.records[student.id] = {
        status: 'unmarked',
        timestamp: null,
        note: '',
      };
    }
    await commitState();
    res.status(201).json({
      student,
      memberDetails: getMemberDetailsMap(),
      state: getPublicState(),
    });
  });

  app.patch('/api/students/:studentId', requireAdmin, async (req: Request, res: Response) => {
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
    if (typeof req.body?.archived === 'boolean') {
      student.archived = req.body.archived;
      student.archivedAt = req.body.archived ? new Date().toISOString() : null;
    }

    if (!state.memberDetails) state.memberDetails = {};
    const existing = state.memberDetails[student.id] ?? {
      weight: '',
      age: '',
      dateOfBirth: '',
      progressLogs: [],
    };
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
        weight:
          req.body?.weight !== undefined ? sanitizeString(req.body.weight, 24) : existing.weight,
        age: nextAge,
        dateOfBirth: nextDob,
        progressLogs: existing.progressLogs ?? [],
      };
    }

    await commitState();
    res.json({ student, memberDetails: getMemberDetailsMap(), state: getPublicState() });
  });

  app.post('/api/students/:studentId/progress', requireAdmin, async (req: Request, res: Response) => {
    const student = state.students.find((s) => s.id === req.params.studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const weight = sanitizeString(req.body?.weight, 24);
    const note = sanitizeString(req.body?.note, 280);
    if (!weight && !note) {
      res.status(400).json({ error: 'Add a weight or a short progress note.' });
      return;
    }
    const rawDate = sanitizeString(req.body?.date, 20);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : formatYMD(new Date());

    if (!state.memberDetails) state.memberDetails = {};
    const existing = state.memberDetails[student.id] ?? {
      weight: '',
      age: '',
      dateOfBirth: '',
      progressLogs: [],
    };
    const entry: ProgressLogEntry = {
      id: `log-${crypto.randomUUID().slice(0, 10)}`,
      date,
      weight,
      note,
      createdAt: new Date().toISOString(),
    };
    const nextLogs = [entry, ...(existing.progressLogs ?? [])].sort((a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    state.memberDetails[student.id] = {
      ...existing,
      weight: weight || existing.weight,
      progressLogs: nextLogs,
    };

    await commitState();
    res.status(201).json({ entry, memberDetails: getMemberDetailsMap(), state: getPublicState() });
  });

  app.delete(
    '/api/students/:studentId/progress/:entryId',
    requireAdmin,
    async (req: Request, res: Response) => {
      const student = state.students.find((s) => s.id === req.params.studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      if (!state.memberDetails?.[student.id]) {
        res.status(404).json({ error: 'Progress entry not found.' });
        return;
      }
      const existing = state.memberDetails[student.id];
      const before = existing.progressLogs ?? [];
      const after = before.filter((e) => e.id !== req.params.entryId);
      if (after.length === before.length) {
        res.status(404).json({ error: 'Progress entry not found.' });
        return;
      }
      state.memberDetails[student.id] = { ...existing, progressLogs: after };
      await commitState();
      res.json({ memberDetails: getMemberDetailsMap(), state: getPublicState() });
    }
  );

  app.delete('/api/students/:studentId', requireAdmin, async (req: Request, res: Response) => {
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
    await commitState();
    res.json({
      memberDetails: getMemberDetailsMap(),
      state: getPublicState(),
    });
  });

  app.post('/api/sessions/generate-month', requireAdmin, async (req: Request, res: Response) => {
    const year = Number(req.body?.year);
    const month = Number(req.body?.month);
    if (
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2100 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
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
    await commitState();
    res.json({ added, codes: getSessionCodes(), state: getPublicState() });
  });

  app.post('/api/sessions/archive-older', requireAdmin, async (req: Request, res: Response) => {
    const rawMonths = Number(req.body?.months);
    const months = Number.isFinite(rawMonths)
      ? Math.max(1, Math.min(60, Math.floor(rawMonths)))
      : 5;
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - months);
    const nowIso = new Date().toISOString();

    let archivedCount = 0;
    for (const ses of state.sessions) {
      if (ses.archived) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ses.date)) continue;
      const [y, m, d] = ses.date.split('-').map(Number);
      const sesDate = new Date(y, m - 1, d, 12, 0, 0);
      if (!Number.isNaN(sesDate.getTime()) && sesDate.getTime() < cutoff.getTime()) {
        ses.archived = true;
        ses.archivedAt = nowIso;
        archivedCount += 1;
      }
    }

    if (archivedCount > 0) {
      await commitState();
    }
    res.json({ archivedCount, codes: getSessionCodes(), state: getPublicState() });
  });

  app.post('/api/sessions', requireAdmin, async (req: Request, res: Response) => {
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
    await commitState();
    const { accessCode: _omit, ...publicSession } = session;
    res
      .status(201)
      .json({ session: publicSession, codes: getSessionCodes(), state: getPublicState() });
  });

  app.patch('/api/sessions/:sessionId', requireAdmin, async (req: Request, res: Response) => {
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
      const code = sanitizeString(req.body.accessCode, 40).replace(/\s+/g, '');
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
    if (req.body?.topic !== undefined) {
      session.topic = sanitizeString(req.body.topic, 120);
    }
    if (req.body?.notes !== undefined) {
      session.notes = sanitizeString(req.body.notes, 2000);
    }
    if (req.body?.resourceUrl !== undefined) {
      const cleaned = sanitizeOptionalUrl(req.body.resourceUrl);
      if (cleaned === 'INVALID') {
        res.status(400).json({ error: 'Please provide a valid slides or resource link (https://...).' });
        return;
      }
      session.resourceUrl = cleaned ?? null;
    }
    if (req.body?.recordingUrl !== undefined) {
      const cleaned = sanitizeOptionalUrl(req.body.recordingUrl);
      if (cleaned === 'INVALID') {
        res.status(400).json({ error: 'Please provide a valid replay or recording link (https://...).' });
        return;
      }
      session.recordingUrl = cleaned ?? null;
    }
    if (typeof req.body?.archived === 'boolean') {
      session.archived = req.body.archived;
      session.archivedAt = req.body.archived ? new Date().toISOString() : null;
    }
    await commitState();
    const { accessCode: _omit, ...publicSession } = session;
    res.json({ session: publicSession, codes: getSessionCodes(), state: getPublicState() });
  });

  app.post(
    '/api/sessions/:sessionId/regenerate-code',
    requireAdmin,
    async (req: Request, res: Response) => {
      const session = state.sessions.find((s) => s.id === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      session.accessCode = generateAccessCode(session.date);
      await commitState();
      res.json({ codes: getSessionCodes(), state: getPublicState() });
    }
  );

  app.post('/api/checkin/:sessionId/verify-code', (req: Request, res: Response) => {
    const session = state.sessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Week not found.' });
      return;
    }
    if (session.archived) {
      res.status(409).json({ error: 'This class is archived. Restore it first to check in.' });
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

  app.post('/api/checkin/:sessionId/register', async (req: Request, res: Response) => {
    const session = state.sessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Week not found.' });
      return;
    }
    if (session.archived) {
      res.status(409).json({ error: 'This class is archived. Restore it first to take attendance.' });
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

    await commitState();
    res.json({ state: getPublicState(), record: session.records[student.id] });
  });

  app.delete('/api/sessions/:sessionId', requireAdmin, async (req: Request, res: Response) => {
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
    await commitState();
    res.json({ state: getPublicState(), codes: getSessionCodes() });
  });

  app.patch(
    '/api/sessions/:sessionId/records/:studentId',
    async (req: Request, res: Response) => {
      const session = state.sessions.find((s) => s.id === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Week not found.' });
        return;
      }
      if (session.locked) {
        res.status(409).json({
          error: 'This day is locked. Unlock it in the Admin Portal to edit attendance.',
        });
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

      const nextNote =
        req.body?.note !== undefined ? sanitizeString(req.body.note, 200) : current.note;

      session.records[req.params.studentId] = {
        status: nextStatus,
        timestamp: nextTimestamp,
        markedAt: nextMarkedAt,
        trainingDate: nextTrainingDate,
        codeDateTag: nextCodeDateTag,
        note: nextNote,
      };

      await commitState();
      res.json({ state: getPublicState() });
    }
  );

  app.post('/api/sessions/:sessionId/mark-all', requireAdmin, async (req: Request, res: Response) => {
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
      if (s.archived) continue;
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

    await commitState();
    res.json({ state: getPublicState() });
  });

  app.post('/api/reset-demo', requireAdmin, async (_req: Request, res: Response) => {
    state = buildSeedState();
    await commitState();
    res.json({ state: getPublicState(), codes: getSessionCodes() });
  });

  // Legacy in-memory video room signaling endpoints (for Node dev server compatibility)
  const videoRooms = new Map<string, Map<string, VideoPeer>>();
  const videoChat = new Map<string, VideoChatMessage[]>();

  const sanitizeRoomId = (raw: unknown): string => {
    const cleaned = sanitizeString(raw, 80).replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned || 'default-room';
  };

  const getRoomPeerList = (roomId: string) => {
    const room = videoRooms.get(roomId);
    if (!room) return [];
    return Array.from(room.values()).map((p) => ({
      peerId: p.peerId,
      name: p.name,
      studentId: p.studentId,
      handRaised: p.handRaised,
      joinedAt: p.joinedAt,
    }));
  };

  const broadcastVideoEvent = (
    roomId: string,
    event: string,
    data: unknown,
    excludePeerId?: string
  ): void => {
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
  };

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

    if (serverless) {
      res.write('retry: 15000\n');
      res.write(
        `event: init\ndata: ${JSON.stringify({ room: roomId, peers: [], messages: [] })}\n\n`
      );
      res.end();
      return;
    }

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

  return { app, hydrateFromSupabase };
}

// ---------------------------------------------------------------------------
// Vercel Serverless Function entry (lazy-initialized, zero relative imports)
// ---------------------------------------------------------------------------
let cachedServerlessApp: ReturnType<typeof createAttendanceApp>['app'] | null = null;

function getServerlessApp() {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createAttendanceApp({ serverless: true }).app;
  }
  return cachedServerlessApp;
}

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

  return getServerlessApp()(req, res);
}
