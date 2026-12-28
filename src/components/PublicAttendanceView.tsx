import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  FileText,
  Lock,
  Minus,
  Phone,
  PlayCircle,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ABSENCE_REASON_PRESETS,
  type Announcement,
  type AttendanceState,
  type FilterStatus,
  type TrainingSession,
} from '../types/attendance';
import {
  calculateOverallStats,
  calculateSessionStats,
  calculateStudentStats,
  formatDateWithDay,
  formatPercent,
  formatRealTimeStamp,
  formatTrainingDayShort,
  formatTelHref,
  getActiveSessions,
  getActiveStudents,
  getRecord,
  normalizeSafeUrl,
} from '../utils/calculations';
import type { ConnectionState } from '../hooks/useAttendance';
import { COMPANY_LOGO_URL, COMPANY_NAME } from '../lib/brand';
import { MemberProfileDrawer } from './MemberProfileDrawer';
import { NoticeBoard } from './NoticeBoard';

interface PublicAttendanceViewProps {
  state: AttendanceState;
  announcements: Announcement[];
  activeSession: TrainingSession;
  connection: ConnectionState;
  viewers: number;
  verifiedCode?: string;
  onSelectSession: (sessionId: string) => void;
  onVerifyCode: (
    sessionId: string,
    code: string
  ) => Promise<{ ok: boolean; error?: string; trainingDate?: string; codeDateTag?: string }>;
  onClearVerifiedCode: (sessionId: string) => void;
  onRegister: (
    sessionId: string,
    payload: {
      studentId: string;
      status: 'present' | 'absent';
      code: string;
      note?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function PublicAttendanceView({
  state,
  announcements,
  activeSession,
  connection,
  viewers,
  verifiedCode,
  onSelectSession,
  onVerifyCode,
  onClearVerifiedCode,
  onRegister,
}: PublicAttendanceViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [absentForId, setAbsentForId] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const canRegister = !activeSession.locked && Boolean(verifiedCode);

  const activeStudents = useMemo(() => getActiveStudents(state.students), [state.students]);
  const activeSessions = useMemo(() => getActiveSessions(state.sessions), [state.sessions]);

  const studentIds = useMemo(() => activeStudents.map((s) => s.id), [activeStudents]);
  const stats = useMemo(
    () => calculateSessionStats(activeSession, studentIds),
    [activeSession, studentIds]
  );

  const seasonSummary = useMemo(() => {
    const overall = calculateOverallStats(state);
    const byStudent = new Map(
      activeStudents.map((s) => [s.id, calculateStudentStats(s.id, activeSessions)])
    );
    let completedAll = 0;
    let atLeast75 = 0;
    for (const st of byStudent.values()) {
      if (st.sessionsTotal > 0 && st.present === st.sessionsTotal) completedAll += 1;
      if (st.sessionsTotal > 0 && st.attendancePercent >= 75) atLeast75 += 1;
    }
    return { overall, byStudent, completedAll, atLeast75 };
  }, [activeSessions, activeStudents, state]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((student) => {
      const rec = getRecord(activeSession, student.id);
      if (filter !== 'all' && rec.status !== filter) return false;
      if (!q) return true;
      return (
        student.name.toLowerCase().includes(q) ||
        student.role.toLowerCase().includes(q) ||
        rec.note.toLowerCase().includes(q)
      );
    });
  }, [activeSession, activeStudents, filter, search]);

  const profileStudent = useMemo(
    () => state.students.find((s) => s.id === profileStudentId) ?? null,
    [profileStudentId, state.students]
  );

  const safeResourceUrl = normalizeSafeUrl(activeSession.resourceUrl);
  const safeRecordingUrl = normalizeSafeUrl(activeSession.recordingUrl);
  const hasLessonInfo = Boolean(
    activeSession.topic?.trim() ||
      activeSession.notes?.trim() ||
      safeResourceUrl ||
      safeRecordingUrl
  );

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || verifying) return;
    setVerifying(true);
    setCodeError(null);
    setFeedback(null);
    const res = await onVerifyCode(activeSession.id, codeInput.trim());
    setVerifying(false);
    if (!res.ok) {
      setCodeError(res.error || 'Wrong training code. Please check with your Admin.');
      return;
    }
    setCodeInput('');
  };

  const handleMark = async (
    studentId: string,
    studentName: string,
    status: 'present' | 'absent',
    note = ''
  ) => {
    if (!verifiedCode || activeSession.locked) return;
    setSubmittingId(studentId);
    setFeedback(null);
    const res = await onRegister(activeSession.id, {
      studentId,
      status,
      code: verifiedCode,
      note: status === 'absent' ? note.trim() : '',
    });
    setSubmittingId(null);

    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Could not save attendance.' });
      if (res.error?.toLowerCase().includes('code')) {
        onClearVerifiedCode(activeSession.id);
      }
      return;
    }

    const nowTime = new Date().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setFeedback({
      ok: true,
      text: `${studentName} marked ${status === 'present' ? 'Present' : 'Absent'} at ${nowTime}.`,
    });
    setAbsentForId(null);
    setReasonDraft('');
  };

  return (
    <div className="space-y-6">
      <NoticeBoard announcements={announcements} />

      {/* Framed Opening Header with Record Secure Logo Background */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {/* Background logo spanning from Friday Training Program heading down to code entry */}
        <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
          <img
            src={COMPANY_LOGO_URL}
            alt=""
            className="w-full h-full object-cover sm:object-contain object-center opacity-[0.28] mix-blend-multiply scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-white/25 to-white/55" />
        </div>

        <div className="relative z-10 p-5 sm:p-7 space-y-5">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-medium">
                <span>{COMPANY_NAME}</span>
                <span aria-hidden="true">·</span>
                <span>{state.programName}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    connection === 'live'
                      ? 'text-emerald-700 font-semibold'
                      : 'text-amber-700 font-semibold'
                  }
                >
                  {connection === 'live' ? 'Live' : connection === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
                </span>
                {viewers > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{viewers} viewing</span>
                  </>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {activeSession.title}
              </h1>
              <p className="text-sm text-slate-700 tabular-nums font-medium">
                {formatDateWithDay(activeSession.date)} · {activeSession.startTime}–{activeSession.endTime} ·{' '}
                {activeSession.location}
              </p>
              <p className="pt-1 text-sm italic text-slate-700 max-w-2xl">
                Punctuality builds trust and excellence—arriving on time shows respect for yourself and sets the pace for the whole team.
              </p>
            </div>

            {activeSessions.length > 1 && (
              <select
                aria-label="Choose training day"
                value={activeSession.id}
                onChange={(e) => {
                  setAbsentForId(null);
                  setCodeError(null);
                  setFeedback(null);
                  onSelectSession(e.target.value);
                }}
                className="h-10 px-3 text-sm font-medium bg-white/95 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 max-w-[240px] shrink-0"
              >
                {activeSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} {s.locked ? '(Closed)' : '(Open)'}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white/85 backdrop-blur-[2px] border border-slate-200/90 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Attendance</div>
              <div className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums">
                {formatPercent(stats.attendancePercent)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Present</div>
              <div className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-emerald-700 tabular-nums">
                {stats.present}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Absent</div>
              <div className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-red-700 tabular-nums">
                {stats.absent}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Not marked</div>
              <div className="mt-1 font-mono text-2xl sm:text-3xl font-semibold text-slate-600 tabular-nums">
                {stats.unmarked}
              </div>
            </div>
          </div>

          {/* Simple Code Gate / Open Status */}
          {activeSession.locked ? (
            <div className="p-4 sm:p-5 bg-slate-100/90 backdrop-blur-[2px] border border-slate-200 rounded-xl flex items-center gap-3 text-sm text-slate-700">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                Registration for <strong>{activeSession.title}</strong> is closed. You can view who was present and absent below.
              </span>
            </div>
          ) : !verifiedCode ? (
            <form
              onSubmit={handleUnlock}
              className="bg-white/92 backdrop-blur-[2px] border border-teal-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>Enter today&apos;s training code to mark attendance</span>
                </div>
                <p className="text-xs text-slate-600">
                  Ask your Admin for the code shared in the group, then tap Present or Absent next to your name.
                </p>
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
                  placeholder="FRI-20261204-XXXX"
                  aria-label="Training code"
                  autoComplete="one-time-code"
                  className="h-11 px-3.5 text-sm font-mono uppercase bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700 w-full sm:w-52"
                />
                <button
                  type="submit"
                  disabled={verifying || !codeInput.trim()}
                  className="h-11 px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {verifying ? 'Checking...' : 'Open register'}
                </button>
              </div>
            </form>
          ) : (
            <div className="px-4 py-3.5 bg-emerald-50/95 backdrop-blur-[2px] border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-sm text-emerald-900">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="font-medium">
                  Code accepted — tap Present or Absent next to your name below.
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
        </div>
      </section>

      {/* Compact Lesson Notes & Replay card (shown only when saved for this class) */}
      {hasLessonInfo && (
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700">
              Class notes & resources
            </div>
            {activeSession.topic && (
              <h2 className="font-display text-base font-semibold text-slate-900">
                {activeSession.topic}
              </h2>
            )}
            {activeSession.notes && (
              <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                {activeSession.notes}
              </p>
            )}
          </div>
          {(safeResourceUrl || safeRecordingUrl) && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {safeResourceUrl && (
                <a
                  href={safeResourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-teal-700" />
                  <span>Slides / Notes</span>
                </a>
              )}
              {safeRecordingUrl && (
                <a
                  href={safeRecordingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>Watch replay</span>
                </a>
              )}
            </div>
          )}
        </section>
      )}

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border flex items-center justify-between gap-3 text-sm ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Clean Public Attendance List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name..."
              aria-label="Search name"
              className="w-full sm:w-60 h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: `All (${stats.total})` },
                { id: 'present', label: `Present (${stats.present})` },
                { id: 'absent', label: `Absent (${stats.absent})` },
                { id: 'unmarked', label: `Not marked (${stats.unmarked})` },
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

        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="tabular-nums">
            Season record ({activeSessions.length} {activeSessions.length === 1 ? 'week' : 'weeks'}):{' '}
            <strong className="text-slate-900 font-semibold">
              {formatPercent(seasonSummary.overall.averageSessionPercent)}
            </strong>{' '}
            average
          </span>
          <span className="tabular-nums">
            Attended all weeks:{' '}
            <strong className="text-emerald-700 font-semibold">
              {seasonSummary.completedAll}/{activeStudents.length}
            </strong>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            75%+:{' '}
            <strong className="text-slate-900 font-semibold">
              {seasonSummary.atLeast75}/{activeStudents.length}
            </strong>
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredStudents.length === 0 ? (
            <p className="py-12 px-5 text-center text-sm text-slate-500">
              No names match your current search or filter.
            </p>
          ) : (
            filteredStudents.map((student, idx) => {
              const rec = getRecord(activeSession, student.id);
              const studentSeason = seasonSummary.byStudent.get(student.id) ?? {
                sessionsTotal: activeSessions.length,
                present: 0,
                absent: 0,
                unmarked: activeSessions.length,
                attendancePercent: 0,
              };
              const seasonTone =
                studentSeason.present === 0 && studentSeason.absent === 0
                  ? 'text-slate-400'
                  : studentSeason.attendancePercent >= 75
                  ? 'text-emerald-700'
                  : studentSeason.attendancePercent >= 50
                  ? 'text-amber-700'
                  : 'text-red-700';
              const isAbsentOpen = absentForId === student.id && canRegister;
              const isBusy = submittingId === student.id;

              return (
                <div key={student.id} className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-mono text-xs text-slate-400 tabular-nums pt-0.5 w-6 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => setProfileStudentId(student.id)}
                            className="font-semibold text-slate-900 hover:text-teal-700 underline-offset-2 hover:underline text-left cursor-pointer"
                          >
                            {student.name}
                          </button>
                          <span className={`font-mono text-xs font-medium tabular-nums ${seasonTone}`}>
                            Season: {formatPercent(studentSeason.attendancePercent)} ({studentSeason.present}/{studentSeason.sessionsTotal})
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
                          <span>{student.role}</span>
                          {student.phone && (
                            <a
                              href={formatTelHref(student.phone)}
                              className="inline-flex items-center gap-1 font-mono text-teal-700 hover:text-teal-900 tabular-nums"
                            >
                              <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{student.phone}</span>
                            </a>
                          )}
                          {rec.timestamp && (
                            <span className="font-mono tabular-nums text-slate-500">
                              {formatTrainingDayShort(rec.trainingDate ?? activeSession.date)} · Marked{' '}
                              {formatRealTimeStamp(rec.markedAt ?? rec.timestamp)}
                            </span>
                          )}
                        </div>
                        {rec.status === 'absent' && rec.note && (
                          <div className="mt-1 text-xs text-red-700">Reason: {rec.note}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-9 sm:pl-0">
                      {!canRegister ? (
                        rec.status === 'present' ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                            <Check className="w-4 h-4" />
                            <span>Present</span>
                          </span>
                        ) : rec.status === 'absent' ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700">
                            <X className="w-4 h-4" />
                            <span>Absent</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                            <Minus className="w-3.5 h-3.5" />
                            <span>Not marked</span>
                          </span>
                        )
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMark(student.id, student.name, 'present')}
                            className={`h-9 px-3.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                              rec.status === 'present'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-600 hover:text-emerald-700'
                            }`}
                          >
                            {rec.status === 'present' ? 'Present ✓' : 'Present'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setAbsentForId(isAbsentOpen ? null : student.id);
                              setReasonDraft(rec.note);
                            }}
                            className={`h-9 px-3.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                              rec.status === 'absent'
                                ? 'bg-red-700 text-white border-red-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-red-600 hover:text-red-700'
                            }`}
                          >
                            Absent
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isAbsentOpen && (
                    <div className="mt-3 ml-0 sm:ml-9 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                      <div className="text-xs font-medium text-slate-700">
                        Reason for absence (optional)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ABSENCE_REASON_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleMark(student.id, student.name, 'absent', preset)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-red-300 hover:text-red-800 rounded-md cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={200}
                          value={reasonDraft}
                          onChange={(e) => setReasonDraft(e.target.value)}
                          placeholder="Or type a short reason..."
                          className="flex-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleMark(student.id, student.name, 'absent', reasonDraft)
                            }
                            className="h-9 px-3.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                          >
                            Save absent
                          </button>
                          <button
                            type="button"
                            onClick={() => setAbsentForId(null)}
                            className="h-9 px-2.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      <MemberProfileDrawer
        student={profileStudent}
        sessions={state.sessions}
        isAdmin={false}
        onClose={() => setProfileStudentId(null)}
      />
    </div>
  );
}
