import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Clock, Search, ShieldCheck, X } from 'lucide-react';
import { COMPANY_LOGO_URL, COMPANY_NAME } from '../lib/brand';
import {
  ABSENCE_REASON_PRESETS,
  type AttendanceState,
  type AttendanceStatus,
  type TrainingSession,
} from '../types/attendance';
import {
  calculateSessionStats,
  formatDateWithDay,
  formatPercent,
  formatRegisterDateTime,
  getActiveStudents,
  getRecord,
  toDatetimeLocalValue,
} from '../utils/calculations';

interface SelfCheckInViewProps {
  state: AttendanceState;
  session: TrainingSession;
  verifiedCode?: string;
  onVerifyCode: (sessionId: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  onClearVerifiedCode: (sessionId: string) => void;
  onRegister: (
    sessionId: string,
    payload: {
      studentId: string;
      status: 'present' | 'absent';
      code: string;
      note?: string;
      timestamp?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onExit: () => void;
}

export function SelfCheckInView({
  state,
  session,
  verifiedCode,
  onVerifyCode,
  onClearVerifiedCode,
  onRegister,
  onExit,
}: SelfCheckInViewProps) {
  const [enteredCode, setEnteredCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [customTime, setCustomTime] = useState<string>(() => toDatetimeLocalValue(null));
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    name: string;
    status: AttendanceStatus;
    when: string;
    reason?: string;
  } | null>(null);

  const activeStudents = useMemo(() => getActiveStudents(state.students), [state.students]);
  const studentIds = useMemo(() => activeStudents.map((s) => s.id), [activeStudents]);
  const stats = useMemo(() => calculateSessionStats(session, studentIds), [session, studentIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter(
      (s) => s.name.toLowerCase().includes(q) || s.role.toLowerCase().includes(q)
    );
  }, [activeStudents, search]);

  const selectedStudent = activeStudents.find((s) => s.id === selectedId) ?? null;

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enteredCode.trim() || verifying) return;
    setVerifying(true);
    setCodeError(null);
    const result = await onVerifyCode(session.id, enteredCode.trim());
    setVerifying(false);
    if (!result.ok) {
      setCodeError(result.error || 'Invalid training code.');
      return;
    }
    setEnteredCode('');
  };

  const submitStatus = async (
    studentId: string,
    studentName: string,
    status: 'present' | 'absent',
    reasonText?: string
  ) => {
    if (!verifiedCode) return;
    setRegisterError(null);
    setSubmittingId(studentId);
    const parsedDate = customTime ? new Date(customTime) : new Date();
    const isoTimestamp = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const realNow = new Date();
    const result = await onRegister(session.id, {
      studentId,
      status,
      code: verifiedCode,
      note: status === 'absent' ? (reasonText ?? note).trim() : '',
      timestamp: isoTimestamp,
    });
    setSubmittingId(null);

    if (!result.ok) {
      setRegisterError(result.error || 'Could not register attendance.');
      if (result.error?.toLowerCase().includes('code')) {
        onClearVerifiedCode(session.id);
        setCodeError(result.error);
      }
      return;
    }

    setConfirmation({
      name: studentName,
      status,
      when: `${formatDateWithDay(session.date)} · Marked at ${realNow.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`,
      reason: status === 'absent' ? (reasonText ?? note).trim() : undefined,
    });
    setSelectedId(null);
    setNote('');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <img
            src={COMPANY_LOGO_URL}
            alt={COMPANY_NAME}
            className="h-9 w-auto object-contain mix-blend-multiply"
          />
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {session.title}
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {formatDateWithDay(session.date)} · {session.startTime}–{session.endTime} · {session.location}
          </p>
        </div>

        <div className="grid grid-cols-3 bg-white border border-slate-200 rounded-xl divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Attendance</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {formatPercent(stats.attendancePercent)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Present</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              {stats.present}/{stats.total}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Absent</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-red-700 tabular-nums">
              {stats.absent}
            </div>
          </div>
        </div>

        {session.locked && (
          <div className="p-4 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-700">
            This day is locked. Attendance can no longer be submitted.
          </div>
        )}

        {confirmation && (
          <div
            role="status"
            className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-sm ${
              confirmation.status === 'present'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div>
              <strong>{confirmation.name}</strong> marked{' '}
              <strong>{confirmation.status === 'present' ? 'Present' : 'Absent'}</strong>.
              <div className="mt-0.5 text-xs font-mono opacity-80 tabular-nums">
                {confirmation.when}
                {confirmation.reason ? ` · Reason: ${confirmation.reason}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="text-xs font-medium underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {registerError && (
          <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
            {registerError}
          </div>
        )}

        {!session.locked && !verifiedCode ? (
          <form onSubmit={handleVerifySubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Enter training code
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Enter the code shared by your Admin to register Present or Absent.
                </p>
              </div>
            </div>
            <input
              type="text"
              autoComplete="one-time-code"
              maxLength={40}
              required
              value={enteredCode}
              onChange={(e) => {
                setEnteredCode(e.target.value);
                setCodeError(null);
              }}
              placeholder="FRI-20261204-XXXX"
              className="w-full h-12 px-4 font-mono text-lg uppercase tracking-wider text-center bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
            />
            {codeError && <p className="text-xs text-red-700 font-medium">{codeError}</p>}
            <button
              type="submit"
              disabled={verifying || !enteredCode.trim()}
              className="w-full h-11 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {verifying ? 'Checking...' : 'Open register'}
            </button>
          </form>
        ) : (
          !session.locked && (
            <>
              <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-3 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Code accepted. Tap Present or Absent next to your name.
                </span>
                <button
                  type="button"
                  onClick={() => onClearVerifiedCode(session.id)}
                  className="font-medium underline cursor-pointer shrink-0"
                >
                  Change code
                </button>
              </div>

              <div className="p-4 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Check-in time</span>
                </div>
                <input
                  type="datetime-local"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                  className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find your name..."
                  className="w-full h-11 pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              {selectedStudent && (
                <div className="p-5 bg-white border border-slate-300 rounded-xl space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Reason for absence — {selectedStudent.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        setNote('');
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ABSENCE_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNote(preset)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                          note === preset
                            ? 'bg-red-700 text-white border-red-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-red-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Enter reason for being absent..."
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={submittingId === selectedStudent.id}
                      onClick={() => submitStatus(selectedStudent.id, selectedStudent.name, 'absent')}
                      className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                    >
                      Confirm absent
                    </button>
                  </div>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {filtered.map((student) => {
                  const rec = getRecord(session, student.id);
                  return (
                    <div key={student.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{student.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {student.role} ·{' '}
                          {rec.status === 'present'
                            ? `Present (${formatRegisterDateTime(rec.markedAt ?? rec.timestamp)})`
                            : rec.status === 'absent'
                            ? `Absent${rec.note ? ` (${rec.note})` : ''}`
                            : 'Not marked'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={submittingId === student.id}
                          onClick={() => submitStatus(student.id, student.name, 'present')}
                          className={`inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium rounded-lg border cursor-pointer disabled:opacity-50 ${
                            rec.status === 'present'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>Present</span>
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === student.id}
                          onClick={() => {
                            setSelectedId(student.id);
                            setNote(rec.note);
                          }}
                          className="h-10 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          Absent
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )
        )}
      </main>
    </div>
  );
}
