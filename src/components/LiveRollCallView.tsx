import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Minus,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlock,
  UserX,
  X,
} from 'lucide-react';
import {
  ABSENCE_REASON_PRESETS,
  type AttendanceState,
  type AttendanceStatus,
  type FilterStatus,
  type TrainingSession,
} from '../types/attendance';
import {
  calculateSessionStats,
  calculateStudentStats,
  formatDateWithDay,
  formatDayAndTime,
  formatPercent,
  formatRealTimeStamp,
  formatTelHref,
  formatTrainingDayShort,
  getActiveSessions,
  getActiveStudents,
  getRecord,
  toDatetimeLocalValue,
} from '../utils/calculations';
import type { ConnectionState } from '../hooks/useAttendance';

interface LiveRollCallViewProps {
  state: AttendanceState;
  activeSession: TrainingSession;
  viewers: number;
  connection: ConnectionState;
  isAdmin: boolean;
  adminCode?: string;
  verifiedCode?: string;
  onVerifyCode: (
    sessionId: string,
    code: string
  ) => Promise<{ ok: boolean; error?: string; trainingDate?: string; codeDateTag?: string }>;
  onClearVerifiedCode: (sessionId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onOpenSelfCheckIn: (sessionId: string) => void;
  onOpenAdmin: () => void;
  onMark: (
    sessionId: string,
    studentId: string,
    status?: AttendanceStatus,
    note?: string,
    timestamp?: string | null
  ) => Promise<boolean>;
  onBulkMark: (sessionId: string, status: AttendanceStatus, onlyUnmarked: boolean) => Promise<boolean>;
  onToggleLock: (sessionId: string, locked: boolean) => Promise<boolean>;
  onToggleRequireCode: (sessionId: string, requireAccessCode: boolean) => Promise<boolean>;
  onRegenerateCode: (sessionId: string) => Promise<string | null>;
  onOpenProfile?: (studentId: string) => void;
}

export function LiveRollCallView({
  state,
  activeSession,
  viewers,
  connection,
  isAdmin,
  adminCode,
  verifiedCode,
  onVerifyCode,
  onClearVerifiedCode,
  onSelectSession,
  onOpenNewSession,
  onOpenSelfCheckIn,
  onOpenAdmin,
  onMark,
  onBulkMark,
  onToggleLock,
  onToggleRequireCode,
  onRegenerateCode,
  onOpenProfile,
}: LiveRollCallViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [reasonStudentId, setReasonStudentId] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState('');
  const [timeStudentId, setTimeStudentId] = useState<string | null>(null);
  const [timeDraft, setTimeDraft] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifyingCode, setVerifyingCode] = useState(false);

  const canMarkAny = !activeSession.locked && (isAdmin || Boolean(verifiedCode));
  const canMarkStudent = (_studentId: string) => canMarkAny;

  const handleUnlockWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || verifyingCode) return;
    setVerifyingCode(true);
    setCodeError(null);
    const res = await onVerifyCode(activeSession.id, codeInput.trim());
    setVerifyingCode(false);
    if (!res.ok) {
      setCodeError(res.error || 'Invalid weekly training code.');
      return;
    }
    setCodeInput('');
  };

  const activeStudents = useMemo(() => getActiveStudents(state.students), [state.students]);
  const activeSessions = useMemo(() => getActiveSessions(state.sessions), [state.sessions]);

  const studentIds = useMemo(() => activeStudents.map((s) => s.id), [activeStudents]);
  const stats = useMemo(
    () => calculateSessionStats(activeSession, studentIds),
    [activeSession, studentIds]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((student) => {
      const rec = getRecord(activeSession, student.id);
      if (filter !== 'all' && rec.status !== filter) return false;
      if (!q) return true;
      return (
        student.name.toLowerCase().includes(q) ||
        student.role.toLowerCase().includes(q) ||
        (student.phone ?? '').toLowerCase().includes(q) ||
        rec.note.toLowerCase().includes(q)
      );
    });
  }, [activeSession, activeStudents, filter, search]);

  const absentees = useMemo(
    () => activeStudents.filter((s) => getRecord(activeSession, s.id).status === 'absent'),
    [activeSession, activeStudents]
  );

  const unmarkedStudents = useMemo(
    () => activeStudents.filter((s) => getRecord(activeSession, s.id).status === 'unmarked'),
    [activeSession, activeStudents]
  );

  const getDraftKey = (studentId: string) => `${activeSession.id}:${studentId}`;

  const commitNote = async (studentId: string) => {
    const key = getDraftKey(studentId);
    const draft = noteDrafts[key];
    if (draft === undefined) return;
    const saved = getRecord(activeSession, studentId).note;
    if (draft.trim() !== saved) {
      await onMark(activeSession.id, studentId, undefined, draft.trim());
    }
    setNoteDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const openAbsenceReason = (studentId: string) => {
    const rec = getRecord(activeSession, studentId);
    setReasonStudentId(studentId);
    setReasonDraft(rec.note);
  };

  const saveAbsenceReason = async (studentId: string, reasonText: string) => {
    await onMark(activeSession.id, studentId, 'absent', reasonText.trim());
    setReasonStudentId(null);
    setReasonDraft('');
  };

  const openTimeEditor = (studentId: string) => {
    const rec = getRecord(activeSession, studentId);
    setTimeStudentId(studentId);
    setTimeDraft(toDatetimeLocalValue(rec.timestamp));
  };

  const saveTimeEdit = async (studentId: string) => {
    if (!timeDraft) {
      setTimeStudentId(null);
      return;
    }
    const parsed = new Date(timeDraft);
    if (Number.isNaN(parsed.getTime())) return;
    const rec = getRecord(activeSession, studentId);
    const nextStatus = rec.status === 'unmarked' ? 'present' : undefined;
    await onMark(activeSession.id, studentId, nextStatus, undefined, parsed.toISOString());
    setTimeStudentId(null);
    setTimeDraft('');
  };

  const handleCopyCode = async () => {
    if (!adminCode) return;
    try {
      await navigator.clipboard.writeText(adminCode);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = adminCode;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleLockClick = () => {
    if (!isAdmin) {
      onOpenAdmin();
      return;
    }
    onToggleLock(activeSession.id, !activeSession.locked);
  };

  return (
    <div className="space-y-6">
      {/* Session Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            <span>{state.programName}</span>
            <span aria-hidden="true">·</span>
            <span>{state.cohort}</span>
            <span aria-hidden="true">·</span>
            <span className={connection === 'live' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {connection === 'live' ? 'Live sync active' : connection === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
            </span>
            {viewers > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{viewers} viewing</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            {activeSession.title}
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {formatDateWithDay(activeSession.date)}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            {activeSession.startTime}–{activeSession.endTime}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            {activeSession.location}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            Instructor: {activeSession.instructor}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          <button
            type="button"
            onClick={handleLockClick}
            title={
              activeSession.locked
                ? 'Unlock this session so attendance, reasons, and times can be edited again (Admin only)'
                : 'Lock this session after roll call closes to freeze attendance and block further edits (Admin only)'
            }
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {activeSession.locked ? (
              <>
                <Unlock className="w-4 h-4 text-slate-600" />
                <span>Unlock week</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-slate-600" />
                <span>Lock week</span>
              </>
            )}
          </button>

          <select
            aria-label="Select training week"
            value={activeSession.id}
            onChange={(e) => {
              setReasonStudentId(null);
              setTimeStudentId(null);
              onSelectSession(e.target.value);
            }}
            className="h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 max-w-[260px]"
          >
            {activeSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={isAdmin ? onOpenNewSession : onOpenAdmin}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add week</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-x-0 sm:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Week attendance</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {formatPercent(stats.attendancePercent)}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-700 transition-[width] duration-200"
              style={{ width: `${Math.min(100, Math.max(0, stats.attendancePercent))}%` }}
            />
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Present</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
              {stats.present}
            </span>
            <span className="text-sm text-slate-500 tabular-nums">of {stats.total} students</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {stats.total > 0 ? `${Math.round((stats.present / stats.total) * 100)}% checked in` : 'No students'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Absent</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold text-red-700 tabular-nums">
              {stats.absent}
            </span>
            <span className="text-sm text-slate-500 tabular-nums">
              {stats.absent === 1 ? 'student' : 'students'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {stats.total > 0 ? `${Math.round((stats.absent / stats.total) * 100)}% absent` : '—'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Unmarked</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-700 tabular-nums">
              {stats.unmarked}
            </span>
            <span className="text-sm text-slate-500 tabular-nums">awaiting check-in</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {stats.marked} of {stats.total} marked
          </div>
        </div>
      </div>

      {activeSession.locked && (
        <div className="px-4 py-3 bg-slate-100 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <span>
            This week is locked — attendance, reasons, and timestamps are frozen while records remain visible to everyone.
          </span>
          <button
            type="button"
            onClick={handleLockClick}
            className="font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer no-print"
          >
            {isAdmin ? 'Unlock week' : 'Unlock in Admin Portal'}
          </button>
        </div>
      )}

      {!activeSession.locked && !isAdmin && !verifiedCode && (
        <form
          onSubmit={handleUnlockWithCode}
          className="bg-white border border-teal-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>Enter this week&apos;s training code to mark attendance</span>
            </div>
            {codeError && (
              <p role="alert" className="text-xs font-medium text-red-700 pt-1">
                {codeError}
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setCodeError(null);
              }}
              placeholder="e.g., FRI-20261204-XXXX"
              aria-label="Weekly training code"
              className="h-10 px-3 text-sm font-mono uppercase bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700 w-full sm:w-52"
            />
            <button
              type="submit"
              disabled={verifyingCode || !codeInput.trim()}
              className="h-10 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {verifyingCode ? 'Checking...' : 'Unlock marking'}
            </button>
          </div>
        </form>
      )}

      {!activeSession.locked && !isAdmin && verifiedCode && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-sm text-emerald-900 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="font-medium">
              Code verified · Training day: {formatDateWithDay(activeSession.date)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onClearVerifiedCode(activeSession.id)}
            className="text-xs font-medium text-emerald-800 underline hover:text-emerald-950 whitespace-nowrap cursor-pointer"
          >
            Lock code
          </button>
        </div>
      )}

      {/* Main Split: Attendance Table + Right Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Toolbar */}
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student or reason..."
                  aria-label="Search students"
                  className="w-full sm:w-56 h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                />
              </div>

              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    { id: 'present', label: `Present (${stats.present})` },
                    { id: 'absent', label: `Absent (${stats.absent})` },
                    { id: 'unmarked', label: `Unmarked (${stats.unmarked})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === tab.id
                        ? 'bg-white text-slate-900 border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {isAdmin && !activeSession.locked && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {stats.unmarked > 0 && (
                  <button
                    type="button"
                    onClick={() => onBulkMark(activeSession.id, 'absent', true)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Mark unmarked absent
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onBulkMark(activeSession.id, 'present', false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Mark all present
                </button>
              </div>
            )}
          </div>

          {/* Roster Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-4 pr-2 w-10">#</th>
                  <th className="py-3 px-3">Student</th>
                  <th className="py-3 px-3 w-28">Status</th>
                  <th className="py-3 px-3 min-w-[160px]">Day & time</th>
                  <th className="py-3 px-3 min-w-[170px]">Absence reason / note</th>
                  <th className="py-3 pl-3 pr-4 text-right w-40 no-print">Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 px-4 text-center text-slate-500">
                      {activeStudents.length === 0
                        ? 'No students enrolled yet. Add members from the Admin Portal.'
                        : 'No students match your current search or status filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student) => {
                    const globalIndex = activeStudents.findIndex((s) => s.id === student.id) + 1;
                    const rec = getRecord(activeSession, student.id);
                    const studentSeason = calculateStudentStats(student.id, activeSessions);
                    const seasonTone =
                      studentSeason.present === 0 && studentSeason.absent === 0
                        ? 'text-slate-400'
                        : studentSeason.attendancePercent >= 75
                        ? 'text-emerald-700'
                        : studentSeason.attendancePercent >= 50
                        ? 'text-amber-700'
                        : 'text-red-700';
                    const draftKey = getDraftKey(student.id);
                    const noteValue = noteDrafts[draftKey] !== undefined ? noteDrafts[draftKey] : rec.note;
                    const stamp = formatDayAndTime(rec.timestamp);
                    const rowCanMark = canMarkStudent(student.id);
                    const showReasonEditor = reasonStudentId === student.id && rowCanMark;
                    const showTimeEditor = timeStudentId === student.id && rowCanMark;

                    return (
                      <tr key={student.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-4 pr-2 font-mono text-xs text-slate-400 tabular-nums align-top pt-3.5">
                          {String(globalIndex).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            {onOpenProfile ? (
                              <button
                                type="button"
                                onClick={() => onOpenProfile(student.id)}
                                className="font-semibold text-slate-900 hover:text-teal-700 hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {student.name}
                              </button>
                            ) : (
                              <span className="font-semibold text-slate-900">{student.name}</span>
                            )}
                            <span className={`font-mono text-[11px] font-medium tabular-nums ${seasonTone}`}>
                              {formatPercent(studentSeason.attendancePercent)} ({studentSeason.present}/{studentSeason.sessionsTotal})
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{student.role}</span>
                            {student.phone && (
                              <>
                                <span aria-hidden="true">·</span>
                                <a
                                  href={formatTelHref(student.phone)}
                                  className="inline-flex items-center gap-1 font-mono text-teal-700 hover:text-teal-900 tabular-nums"
                                >
                                  <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>{student.phone}</span>
                                </a>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap align-top pt-3.5">
                          {rec.status === 'present' && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Present</span>
                            </span>
                          )}
                          {rec.status === 'absent' && (
                            <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Absent</span>
                            </span>
                          )}
                          {rec.status === 'unmarked' && (
                            <span className="inline-flex items-center gap-1.5 text-slate-500">
                              <Minus className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Unmarked</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs tabular-nums align-top">
                          {showTimeEditor ? (
                            <div className="space-y-1.5 min-w-[185px]">
                              <input
                                type="datetime-local"
                                autoFocus
                                value={timeDraft}
                                onChange={(e) => setTimeDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveTimeEdit(student.id);
                                  if (e.key === 'Escape') setTimeStudentId(null);
                                }}
                                aria-label={`Edit day and time for ${student.name}`}
                                className="w-full h-8 px-2 text-xs font-mono bg-white border border-teal-700 rounded-md focus:outline-none"
                              />
                              <div className="flex items-center gap-2 font-sans text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => saveTimeEdit(student.id)}
                                  className="px-2 py-0.5 font-medium text-white bg-teal-700 hover:bg-teal-800 rounded cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTimeStudentId(null)}
                                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-1.5 group">
                              {rec.timestamp ? (
                                <div>
                                  <div className="text-slate-900 font-medium">
                                    {rec.trainingDate
                                      ? formatTrainingDayShort(rec.trainingDate)
                                      : stamp.day}
                                  </div>
                                  <div className="text-slate-600">
                                    Marked {formatRealTimeStamp(rec.markedAt ?? rec.timestamp)}
                                  </div>
                                  {rec.codeDateTag && (
                                    <div className="text-[10px] text-teal-700 mt-0.5">
                                      Code day: {rec.codeDateTag}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400 pt-0.5">Unmarked</span>
                              )}
                              {rowCanMark && (
                                <button
                                  type="button"
                                  onClick={() => openTimeEditor(student.id)}
                                  title="Edit day & time"
                                  aria-label={`Edit time for ${student.name}`}
                                  className="p-1 text-slate-400 hover:text-teal-700 rounded cursor-pointer no-print shrink-0"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top">
                          {!rowCanMark ? (
                            <span className="text-xs text-slate-600">{rec.note || '—'}</span>
                          ) : showReasonEditor ? (
                            <div className="space-y-2 py-0.5 min-w-[200px]">
                              <input
                                type="text"
                                autoFocus
                                maxLength={200}
                                value={reasonDraft}
                                placeholder="Why is this student absent?"
                                aria-label={`Absence reason for ${student.name}`}
                                onChange={(e) => setReasonDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveAbsenceReason(student.id, reasonDraft);
                                  if (e.key === 'Escape') setReasonStudentId(null);
                                }}
                                className="w-full h-8 px-2.5 text-xs text-slate-900 bg-white border border-red-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
                              />
                              <div className="flex flex-wrap gap-1">
                                {ABSENCE_REASON_PRESETS.map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => saveAbsenceReason(student.id, preset)}
                                    className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-red-50 hover:text-red-800 rounded cursor-pointer transition-colors"
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => saveAbsenceReason(student.id, reasonDraft)}
                                  className="px-2.5 py-1 font-medium text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
                                >
                                  Save absent
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReasonStudentId(null)}
                                  className="px-2 py-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <input
                              type="text"
                              maxLength={200}
                              value={noteValue}
                              placeholder={rec.status === 'absent' ? 'Add reason for absence' : 'Add note'}
                              aria-label={`Reason or note for ${student.name}`}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({
                                  ...prev,
                                  [draftKey]: e.target.value,
                                }))
                              }
                              onBlur={() => commitNote(student.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className={`w-full h-8 px-2 text-xs text-slate-700 border rounded-md focus:bg-white focus:border-teal-700 focus:outline-none ${
                                rec.status === 'absent' && !noteValue
                                  ? 'bg-red-50/50 border-red-200 placeholder:text-red-400'
                                  : 'bg-transparent border-transparent hover:border-slate-200'
                              }`}
                            />
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap align-top no-print">
                          {rowCanMark ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (reasonStudentId === student.id) setReasonStudentId(null);
                                  onMark(activeSession.id, student.id, 'present');
                                }}
                                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                  rec.status === 'present'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-600 hover:text-emerald-700'
                                }`}
                              >
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => openAbsenceReason(student.id)}
                                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                  rec.status === 'absent'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-red-600 hover:text-red-700'
                                }`}
                              >
                                Absent
                              </button>
                              {rec.status !== 'unmarked' && (
                                <button
                                  type="button"
                                  title="Reset to unmarked"
                                  aria-label={`Reset ${student.name} to unmarked`}
                                  onClick={() => {
                                    if (reasonStudentId === student.id) setReasonStudentId(null);
                                    onMark(activeSession.id, student.id, 'unmarked', '');
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {activeSession.locked ? 'Locked' : 'Code needed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Summary Rail */}
        <div className="xl:col-span-4 space-y-5">
          {/* Training Check-In Code: private to Admin Portal */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 no-print">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Trainee verification
                </h2>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onToggleRequireCode(activeSession.id, !activeSession.requireAccessCode)}
                  className={`text-xs font-medium cursor-pointer whitespace-nowrap ${
                    activeSession.requireAccessCode
                      ? 'text-teal-700 hover:text-teal-900'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {activeSession.requireAccessCode ? 'Code required' : 'Code optional'}
                </button>
              )}
            </div>

            {isAdmin && adminCode ? (
              <>
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="font-mono text-base font-semibold tracking-wider text-slate-900 tabular-nums select-all">
                    {adminCode}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-label="Copy check-in code"
                      className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRegenerateCode(activeSession.id)}
                      aria-label="Generate new check-in code"
                      className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  Visible only while signed in as admin. Share aloud inside the training room.
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Trainees sign in with their personal PIN and verify the weekly code so nobody can mark attendance for someone else.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-0.5 text-sm font-medium">
              <button
                type="button"
                onClick={() => onOpenSelfCheckIn(activeSession.id)}
                className="text-teal-700 hover:text-teal-900 cursor-pointer"
              >
                Public attendance page
              </button>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Admin codes
              </button>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserX className="w-4 h-4 text-red-700" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Absentees
                </h2>
              </div>
              <span className="font-mono text-sm font-semibold text-red-700 tabular-nums">
                {absentees.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {absentees.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">
                  No students are marked absent for this session.
                </p>
              ) : (
                absentees.map((student) => {
                  const rec = getRecord(activeSession, student.id);
                  const stamp = formatDayAndTime(rec.timestamp);
                  return (
                    <div
                      key={student.id}
                      className="px-5 py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {student.name}
                        </div>
                        {student.phone && (
                          <a
                            href={formatTelHref(student.phone)}
                            className="inline-flex items-center gap-1 text-xs font-mono text-teal-700 hover:text-teal-900 tabular-nums mt-0.5"
                          >
                            <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{student.phone}</span>
                          </a>
                        )}
                        <div className="text-xs text-slate-600 mt-0.5">
                          {rec.note || 'No reason recorded'}
                        </div>
                        {rec.timestamp && (
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                            {stamp.day} · Marked {formatRealTimeStamp(rec.markedAt ?? rec.timestamp)}
                          </div>
                        )}
                      </div>
                      {canMarkStudent(student.id) && (
                        <div className="flex flex-col items-end gap-1 shrink-0 no-print">
                          <button
                            type="button"
                            onClick={() => onMark(activeSession.id, student.id, 'present')}
                            className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
                          >
                            Mark present
                          </button>
                          <button
                            type="button"
                            onClick={() => openAbsenceReason(student.id)}
                            className="text-[11px] text-slate-500 hover:text-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            Edit reason
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Awaiting check-in
              </h2>
              <span className="font-mono text-sm font-semibold text-slate-600 tabular-nums">
                {unmarkedStudents.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {unmarkedStudents.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">
                  All students have been marked for this session.
                </p>
              ) : (
                unmarkedStudents.map((student) => (
                  <div
                    key={student.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {student.name}
                      </div>
                      <div className="text-xs text-slate-500">{student.role}</div>
                    </div>
                    {canMarkStudent(student.id) && (
                      <div className="flex items-center gap-2 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => onMark(activeSession.id, student.id, 'present')}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          Present
                        </button>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => openAbsenceReason(student.id)}
                          className="text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
                        >
                          Absent
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
