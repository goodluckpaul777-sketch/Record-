import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Mail,
  Minus,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  MemberPrivateDetails,
  Student,
  TrainingSession,
} from '../types/attendance';
import {
  calculateStudentStats,
  calculateStudentStreak,
  formatDateWithDay,
  formatPercent,
  formatRealTimeStamp,
  formatShortDate,
  formatTelHref,
  getActiveSessions,
  getArchivedSessions,
  getInitials,
  getRecord,
} from '../utils/calculations';

interface MemberProfileDrawerProps {
  student: Student | null;
  sessions: TrainingSession[];
  isAdmin: boolean;
  privateDetails?: MemberPrivateDetails;
  onClose: () => void;
  onAddProgressLog?: (
    studentId: string,
    payload: { date?: string; weight?: string; note: string }
  ) => Promise<boolean>;
  onDeleteProgressLog?: (studentId: string, entryId: string) => Promise<boolean>;
  onToggleArchive?: (studentId: string, archived: boolean) => Promise<boolean>;
  onDeleteStudent?: (studentId: string) => Promise<boolean>;
}

function todayYMD(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function MemberProfileDrawer({
  student,
  sessions,
  isAdmin,
  privateDetails,
  onClose,
  onAddProgressLog,
  onDeleteProgressLog,
  onToggleArchive,
  onDeleteStudent,
}: MemberProfileDrawerProps) {
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [logDate, setLogDate] = useState(todayYMD);
  const [logWeight, setLogWeight] = useState('');
  const [logNote, setLogNote] = useState('');
  const [savingLog, setSavingLog] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setShowArchivedSessions(false);
    setLogDate(todayYMD());
    setLogWeight('');
    setLogNote('');
  }, [student?.id]);

  useEffect(() => {
    if (!student) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [student, onClose]);

  const activeSessions = useMemo(() => getActiveSessions(sessions), [sessions]);
  const archivedSessions = useMemo(() => getArchivedSessions(sessions), [sessions]);

  const stats = useMemo(
    () => (student ? calculateStudentStats(student.id, activeSessions) : null),
    [activeSessions, student]
  );

  const streak = useMemo(
    () => (student ? calculateStudentStreak(student.id, activeSessions) : { best: 0, current: 0 }),
    [activeSessions, student]
  );

  const visibleSessions = useMemo(() => {
    const base = showArchivedSessions ? sessions : activeSessions;
    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [activeSessions, sessions, showArchivedSessions]);

  if (!student || !stats) return null;

  const progressLogs = privateDetails?.progressLogs ?? [];
  const pctTone =
    stats.present === 0 && stats.absent === 0
      ? 'text-slate-500'
      : stats.attendancePercent >= 75
      ? 'text-emerald-700'
      : stats.attendancePercent >= 50
      ? 'text-amber-700'
      : 'text-red-700';

  const handleAddLog = async (e: FormEvent) => {
    e.preventDefault();
    if (!onAddProgressLog || (!logWeight.trim() && !logNote.trim()) || savingLog) return;
    setSavingLog(true);
    const ok = await onAddProgressLog(student.id, {
      date: logDate || todayYMD(),
      weight: logWeight.trim(),
      note: logNote.trim(),
    });
    setSavingLog(false);
    if (ok) {
      setLogWeight('');
      setLogNote('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`${student.name} profile`}
    >
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-full max-w-lg bg-white h-full flex flex-col shadow-xl border-l border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-teal-50 border border-teal-200 text-teal-800 font-semibold text-sm flex items-center justify-center shrink-0">
              {getInitials(student.name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  {student.name}
                </h2>
                {student.archived && (
                  <span className="px-2 py-0.5 text-[11px] font-medium bg-amber-100 text-amber-800 rounded">
                    Archived
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{student.role}</div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs">
                {student.phone && (
                  <a
                    href={formatTelHref(student.phone)}
                    className="inline-flex items-center gap-1 font-mono text-teal-700 hover:text-teal-900 tabular-nums"
                  >
                    <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{student.phone}</span>
                  </a>
                )}
                {student.email && (
                  <a
                    href={`mailto:${student.email}`}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 truncate max-w-[220px]"
                  >
                    <Mail className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{student.email}</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="p-2 text-slate-400 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* 4 Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden bg-slate-50/50">
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Attendance</div>
              <div className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${pctTone}`}>
                {formatPercent(stats.attendancePercent)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Present</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
                {stats.present}/{stats.sessionsTotal}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Missed</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-red-700 tabular-nums">
                {stats.absent}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Best streak</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-teal-800 tabular-nums">
                {streak.best} {streak.best === 1 ? 'wk' : 'wks'}
              </div>
            </div>
          </div>

          {/* Admin-only private details + progress log */}
          {isAdmin && (
            <section className="space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Private details (Admin only)
                </h3>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-[11px] text-slate-500">Weight</div>
                    <div className="font-mono text-sm font-medium text-slate-900 mt-0.5">
                      {privateDetails?.weight || '—'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-[11px] text-slate-500">Age</div>
                    <div className="font-mono text-sm font-medium text-slate-900 mt-0.5">
                      {privateDetails?.age ? `${privateDetails.age} yrs` : '—'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-[11px] text-slate-500">Date of birth</div>
                    <div className="font-mono text-xs font-medium text-slate-900 mt-1">
                      {privateDetails?.dateOfBirth ? formatShortDate(privateDetails.dateOfBirth) : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {onAddProgressLog && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-slate-900">
                      Progress & weight log
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Keep dated notes and weigh-ins without overwriting past entries.
                    </p>
                  </div>

                  <form onSubmit={handleAddLog} className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={logDate}
                        onChange={(e) => setLogDate(e.target.value)}
                        aria-label="Progress date"
                        className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
                      />
                      <input
                        type="text"
                        maxLength={24}
                        value={logWeight}
                        onChange={(e) => setLogWeight(e.target.value)}
                        placeholder="Weight (e.g. 68 kg)"
                        aria-label="Progress weight"
                        className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={280}
                        value={logNote}
                        onChange={(e) => setLogNote(e.target.value)}
                        placeholder="Short note (e.g. Great energy & stamina)"
                        aria-label="Progress note"
                        className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
                      />
                      <button
                        type="submit"
                        disabled={savingLog || (!logWeight.trim() && !logNote.trim())}
                        className="inline-flex items-center gap-1 h-9 px-3 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </form>

                  {progressLogs.length === 0 ? (
                    <p className="text-xs text-slate-400 pt-1">No progress notes saved yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                      {progressLogs.map((entry) => (
                        <div key={entry.id} className="py-2.5 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-medium text-slate-700 tabular-nums">
                                {formatShortDate(entry.date)}
                              </span>
                              {entry.weight && (
                                <span className="font-mono font-semibold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded">
                                  {entry.weight}
                                </span>
                              )}
                            </div>
                            {entry.note && (
                              <p className="text-xs text-slate-600 mt-1 break-words">{entry.note}</p>
                            )}
                          </div>
                          {onDeleteProgressLog && (
                            <button
                              type="button"
                              onClick={() => onDeleteProgressLog(student.id, entry.id)}
                              aria-label="Delete progress entry"
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Attendance History Timeline */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Attendance history
              </h3>
              {archivedSessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchivedSessions((prev) => !prev)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  {showArchivedSessions
                    ? 'Hide archived classes'
                    : `Show archived classes (${archivedSessions.length})`}
                </button>
              )}
            </div>

            {visibleSessions.length === 0 ? (
              <p className="text-xs text-slate-500">No training classes recorded yet.</p>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {visibleSessions.map((ses) => {
                  const rec = getRecord(ses, student.id);
                  return (
                    <div key={ses.id} className="px-4 py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{ses.title}</span>
                          {ses.archived && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 rounded">
                              Archived
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                          {formatDateWithDay(ses.date)}
                          {rec.timestamp ? ` · Marked ${formatRealTimeStamp(rec.markedAt ?? rec.timestamp)}` : ''}
                        </div>
                        {ses.topic && (
                          <div className="text-xs text-teal-800 mt-0.5">Topic: {ses.topic}</div>
                        )}
                        {rec.note && (
                          <div className="text-xs text-red-700 mt-0.5">
                            {rec.status === 'absent' ? `Reason: ${rec.note}` : rec.note}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 pt-0.5">
                        {rec.status === 'present' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <Check className="w-3.5 h-3.5" />
                            <span>Present</span>
                          </span>
                        ) : rec.status === 'absent' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <X className="w-3.5 h-3.5" />
                            <span>Absent</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <Minus className="w-3.5 h-3.5" />
                            <span>Not marked</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer Actions (Admin only) */}
        {isAdmin && (onToggleArchive || onDeleteStudent) && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            {onToggleArchive ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await onToggleArchive(student.id, !student.archived);
                  if (ok) onClose();
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                {student.archived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5 text-teal-700" />
                    <span>Restore member</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5 text-amber-700" />
                    <span>Archive member</span>
                  </>
                )}
              </button>
            ) : (
              <span />
            )}

            {onDeleteStudent && (
              confirmDelete ? (
                <div className="inline-flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onDeleteStudent(student.id);
                      if (ok) onClose();
                    }}
                    className="h-9 px-3 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
