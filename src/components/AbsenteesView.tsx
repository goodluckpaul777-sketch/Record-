import { useMemo, useState } from 'react';
import { Check, Copy, Pencil, Phone } from 'lucide-react';
import {
  ABSENCE_REASON_PRESETS,
  type AttendanceState,
  type AttendanceStatus,
} from '../types/attendance';
import {
  formatDayAndTime,
  formatPercent,
  formatRealTimeStamp,
  formatRegisterDateTime,
  formatTelHref,
  formatTrainingDayShort,
  getActiveSessions,
  getActiveStudents,
  getRecord,
  toDatetimeLocalValue,
} from '../utils/calculations';

interface AbsenteesViewProps {
  state: AttendanceState;
  isAdmin: boolean;
  verifiedCodes: Record<string, string>;
  onMark: (
    sessionId: string,
    studentId: string,
    status?: AttendanceStatus,
    note?: string,
    timestamp?: string | null
  ) => Promise<boolean>;
  onJumpToSession: (sessionId: string) => void;
  onOpenProfile?: (studentId: string) => void;
}

export function AbsenteesView({
  state,
  isAdmin,
  verifiedCodes,
  onMark,
  onJumpToSession,
  onOpenProfile,
}: AbsenteesViewProps) {
  const activeStudents = useMemo(() => getActiveStudents(state.students), [state.students]);
  const activeSessions = useMemo(() => getActiveSessions(state.sessions), [state.sessions]);
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [copied, setCopied] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState('');
  const [timeKey, setTimeKey] = useState<string | null>(null);
  const [timeDraft, setTimeDraft] = useState('');

  const absenceEvents = useMemo(() => {
    const rows: {
      key: string;
      sessionId: string;
      sessionTitle: string;
      date: string;
      timestamp: string | null;
      markedAt?: string | null;
      trainingDate?: string | null;
      codeDateTag?: string | null;
      locked: boolean;
      studentId: string;
      studentName: string;
      role: string;
      phone: string;
      note: string;
    }[] = [];

    for (const session of activeSessions) {
      if (sessionFilter !== 'all' && session.id !== sessionFilter) continue;
      for (const student of activeStudents) {
        const rec = getRecord(session, student.id);
        if (rec.status === 'absent') {
          rows.push({
            key: `${session.id}:${student.id}`,
            sessionId: session.id,
            sessionTitle: session.title,
            date: session.date,
            timestamp: rec.timestamp,
            markedAt: rec.markedAt,
            trainingDate: rec.trainingDate,
            codeDateTag: rec.codeDateTag,
            locked: session.locked,
            studentId: student.id,
            studentName: student.name,
            role: student.role,
            phone: student.phone ?? '',
            note: rec.note,
          });
        }
      }
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [activeSessions, activeStudents, sessionFilter]);

  const byStudent = useMemo(() => {
    return activeStudents
      .map((student) => {
        const missed = activeSessions.filter(
          (s) => getRecord(s, student.id).status === 'absent'
        );
        const totalSessions = activeSessions.length;
        const absencePercent =
          totalSessions > 0 ? (missed.length / totalSessions) * 100 : 0;
        return {
          student,
          missedCount: missed.length,
          absencePercent,
          missedTitles: missed.map((s) => s.title),
        };
      })
      .filter((item) => item.missedCount > 0)
      .sort((a, b) => b.missedCount - a.missedCount);
  }, [activeSessions, activeStudents]);

  const saveReason = async (sessionId: string, studentId: string, text: string) => {
    await onMark(sessionId, studentId, 'absent', text.trim());
    setEditingKey(null);
    setReasonDraft('');
  };

  const saveTime = async (sessionId: string, studentId: string) => {
    if (!timeDraft) {
      setTimeKey(null);
      return;
    }
    const parsed = new Date(timeDraft);
    if (Number.isNaN(parsed.getTime())) return;
    await onMark(sessionId, studentId, undefined, undefined, parsed.toISOString());
    setTimeKey(null);
    setTimeDraft('');
  };

  const handleCopyReport = async () => {
    const lines = [
      `${state.programName} — Absentee Report`,
      `Total recorded absences: ${absenceEvents.length}`,
      '',
      ...absenceEvents.map(
        (ev) =>
          `${ev.studentName} · ${ev.sessionTitle} (${formatRegisterDateTime(ev.timestamp)})${
            ev.note ? ` — Reason: ${ev.note}` : ' — No reason recorded'
          }`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = lines.join('\n');
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Absentees
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Record or update absence reasons, edit each person&apos;s day and time, and track repeat absences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            aria-label="Filter absences by week"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
          >
            <option value="all">All weeks ({activeSessions.length})</option>
            {activeSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopyReport}
            disabled={absenceEvents.length === 0}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy report'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Weekly absence log
            </h2>
            <span className="font-mono text-sm text-slate-600 tabular-nums">
              {absenceEvents.length} {absenceEvents.length === 1 ? 'absence' : 'absences'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-5 pr-3">Student</th>
                  <th className="py-3 px-3">Week</th>
                  <th className="py-3 px-3 min-w-[165px]">Day & time</th>
                  <th className="py-3 px-3 min-w-[200px]">Reason for absence</th>
                  <th className="py-3 pl-3 pr-5 text-right no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {absenceEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-5 text-center text-slate-500">
                      No absences recorded for this selection.
                    </td>
                  </tr>
                ) : (
                  absenceEvents.map((ev) => {
                    const stamp = formatDayAndTime(ev.timestamp);
                    const canEditRow =
                      !ev.locked && (isAdmin || Boolean(verifiedCodes[ev.sessionId]));
                    const isEditing = editingKey === ev.key && canEditRow;
                    const isEditingTime = timeKey === ev.key && canEditRow;

                    return (
                      <tr key={ev.key} className="hover:bg-slate-50/80">
                        <td className="py-3.5 pl-5 pr-3 align-top">
                          {onOpenProfile ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(ev.studentId)}
                              className="font-semibold text-slate-900 hover:text-teal-700 hover:underline underline-offset-2 text-left cursor-pointer"
                            >
                              {ev.studentName}
                            </button>
                          ) : (
                            <div className="font-semibold text-slate-900">{ev.studentName}</div>
                          )}
                          <div className="text-xs text-slate-500">{ev.role}</div>
                          {ev.phone && (
                            <a
                              href={formatTelHref(ev.phone)}
                              className="inline-flex items-center gap-1 text-xs font-mono text-teal-700 hover:text-teal-900 tabular-nums mt-0.5"
                            >
                              <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{ev.phone}</span>
                            </a>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <button
                            type="button"
                            onClick={() => onJumpToSession(ev.sessionId)}
                            className="text-left font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                          >
                            {ev.sessionTitle}
                          </button>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs tabular-nums align-top">
                          {isEditingTime ? (
                            <div className="space-y-1.5 min-w-[180px]">
                              <input
                                type="datetime-local"
                                autoFocus
                                value={timeDraft}
                                onChange={(e) => setTimeDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveTime(ev.sessionId, ev.studentId);
                                  if (e.key === 'Escape') setTimeKey(null);
                                }}
                                aria-label={`Edit time for ${ev.studentName}`}
                                className="w-full h-8 px-2 text-xs font-mono bg-white border border-teal-700 rounded-md focus:outline-none"
                              />
                              <div className="flex items-center gap-2 font-sans text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => saveTime(ev.sessionId, ev.studentId)}
                                  className="px-2 py-0.5 font-medium text-white bg-teal-700 rounded cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTimeKey(null)}
                                  className="text-slate-500 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              {ev.timestamp ? (
                                <div>
                                  <div className="text-slate-900 font-medium">
                                    {ev.trainingDate
                                      ? formatTrainingDayShort(ev.trainingDate)
                                      : stamp.day}
                                  </div>
                                  <div className="text-slate-600">
                                    Marked {formatRealTimeStamp(ev.markedAt ?? ev.timestamp)}
                                  </div>
                                  {ev.codeDateTag && (
                                    <div className="text-[10px] text-teal-700 mt-0.5">
                                      Code day: {ev.codeDateTag}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">Not set</span>
                              )}
                              {canEditRow && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTimeKey(ev.key);
                                    setTimeDraft(toDatetimeLocalValue(ev.timestamp));
                                  }}
                                  aria-label={`Edit time for ${ev.studentName}`}
                                  className="text-slate-400 hover:text-teal-700 cursor-pointer shrink-0 no-print"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                autoFocus
                                maxLength={200}
                                value={reasonDraft}
                                placeholder="Enter reason for absence"
                                onChange={(e) => setReasonDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveReason(ev.sessionId, ev.studentId, reasonDraft);
                                  if (e.key === 'Escape') setEditingKey(null);
                                }}
                                className="w-full h-8 px-2.5 text-xs bg-white border border-teal-700 rounded-md focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-1">
                                {ABSENCE_REASON_PRESETS.map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => saveReason(ev.sessionId, ev.studentId, preset)}
                                    className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 rounded cursor-pointer"
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => saveReason(ev.sessionId, ev.studentId, reasonDraft)}
                                  className="px-2.5 py-1 font-medium text-white bg-teal-700 hover:bg-teal-800 rounded cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <span className={`text-xs ${ev.note ? 'text-slate-700' : 'text-slate-400'}`}>
                                {ev.note || 'No reason recorded'}
                              </span>
                              {canEditRow && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingKey(ev.key);
                                    setReasonDraft(ev.note);
                                  }}
                                  aria-label={`Edit reason for ${ev.studentName}`}
                                  className="text-slate-400 hover:text-teal-700 cursor-pointer shrink-0 no-print"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap align-top no-print">
                          {ev.locked ? (
                            <span className="text-xs text-slate-400">Week locked</span>
                          ) : !canEditRow ? (
                            <button
                              type="button"
                              onClick={() => onJumpToSession(ev.sessionId)}
                              className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                            >
                              Open week
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onMark(ev.sessionId, ev.studentId, 'present', '')}
                              className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
                            >
                              Mark present
                            </button>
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

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Students with absences
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            {byStudent.length === 0 ? (
              <p className="px-5 py-8 text-sm text-slate-500">
                Every student has zero recorded absences.
              </p>
            ) : (
              byStudent.map((item) => (
                <div key={item.student.id} className="px-5 py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    {onOpenProfile ? (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(item.student.id)}
                        className="text-sm font-semibold text-slate-900 hover:text-teal-700 hover:underline underline-offset-2 text-left cursor-pointer"
                      >
                        {item.student.name}
                      </button>
                    ) : (
                      <span className="text-sm font-semibold text-slate-900">
                        {item.student.name}
                      </span>
                    )}
                    <span className="font-mono text-sm font-semibold text-red-700 tabular-nums shrink-0">
                      {item.missedCount} missed ({formatPercent(item.absencePercent)})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.missedTitles.join(' · ')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
