import { useMemo, useState } from 'react';
import {
  Archive,
  CalendarPlus,
  FileText,
  Lock,
  PlayCircle,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { AttendanceState, TrainingSession } from '../types/attendance';
import {
  calculateOverallStats,
  calculateSessionStats,
  formatDateWithDay,
  formatPercent,
  getActiveSessions,
  getActiveStudents,
  isSessionOlderThanMonths,
  normalizeSafeUrl,
} from '../utils/calculations';
import { SwipeableRow } from './SwipeableRow';

interface SessionsViewProps {
  state: AttendanceState;
  activeSessionId: string;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onGenerateMonth: (year: number, month: number) => Promise<number | null>;
  onToggleLock: (sessionId: string, locked: boolean) => Promise<boolean>;
  onSaveNotes?: (
    sessionId: string,
    payload: {
      topic: string;
      notes: string;
      resourceUrl: string | null;
      recordingUrl: string | null;
    }
  ) => Promise<boolean>;
  onArchiveSession?: (sessionId: string) => Promise<boolean>;
  onArchiveOlder?: (months: number) => Promise<number | null>;
  onDeleteSession: (sessionId: string) => Promise<boolean>;
}

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function SessionsView({
  state,
  activeSessionId,
  isAdmin,
  onOpenAdmin,
  onOpenSession,
  onOpenNewSession,
  onGenerateMonth,
  onToggleLock,
  onSaveNotes,
  onArchiveSession,
  onArchiveOlder,
  onDeleteSession,
}: SessionsViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [monthValue, setMonthValue] = useState(currentMonthValue);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [archivingOlder, setArchivingOlder] = useState(false);

  // Inline Lesson Notes & Replay editor state (single click open/save)
  const [notesForId, setNotesForId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState({
    topic: '',
    notes: '',
    resourceUrl: '',
    recordingUrl: '',
  });
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesMsg, setNotesMsg] = useState<string | null>(null);

  const activeStudents = useMemo(() => getActiveStudents(state.students), [state.students]);
  const activeSessions = useMemo(() => getActiveSessions(state.sessions), [state.sessions]);
  const studentIds = useMemo(() => activeStudents.map((s) => s.id), [activeStudents]);
  const overall = useMemo(() => calculateOverallStats(state), [state]);

  const olderSessions = useMemo(
    () => activeSessions.filter((s) => isSessionOlderThanMonths(s.date, 5)),
    [activeSessions]
  );

  const sessionRows = useMemo(
    () =>
      activeSessions.map((session) => ({
        session,
        stats: calculateSessionStats(session, studentIds),
      })),
    [activeSessions, studentIds]
  );

  const openNotesEditor = (session: TrainingSession) => {
    if (notesForId === session.id) {
      setNotesForId(null);
      setNotesMsg(null);
      return;
    }
    setNotesForId(session.id);
    setNotesMsg(null);
    setNotesDraft({
      topic: session.topic ?? '',
      notes: session.notes ?? '',
      resourceUrl: session.resourceUrl ?? '',
      recordingUrl: session.recordingUrl ?? '',
    });
  };

  const handleSaveNotes = async (sessionId: string) => {
    if (!onSaveNotes || savingNotes) return;
    setSavingNotes(true);
    setNotesMsg(null);
    const ok = await onSaveNotes(sessionId, {
      topic: notesDraft.topic.trim(),
      notes: notesDraft.notes.trim(),
      resourceUrl: notesDraft.resourceUrl.trim() || null,
      recordingUrl: notesDraft.recordingUrl.trim() || null,
    });
    setSavingNotes(false);
    if (ok) {
      setNotesMsg('Saved');
      setTimeout(() => setNotesMsg(null), 2000);
      setNotesForId(null);
    }
  };

  const handleGenerate = async () => {
    const [y, m] = monthValue.split('-').map(Number);
    if (!y || !m || generating) return;
    setGenerating(true);
    setGenStatus(null);
    const added = await onGenerateMonth(y, m);
    setGenerating(false);
    if (added === null) return;
    const label = new Date(y, m - 1, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
    setGenStatus(
      added > 0
        ? `Added ${added} Friday ${added === 1 ? 'week' : 'weeks'} for ${label}.`
        : `All Fridays for ${label} are already on the schedule.`
    );
  };

  const handleArchiveOlder = async () => {
    if (!onArchiveOlder || archivingOlder) return;
    setArchivingOlder(true);
    const count = await onArchiveOlder(5);
    setArchivingOlder(false);
    if (count !== null) {
      setGenStatus(
        count > 0
          ? `Moved ${count} ${count === 1 ? 'class' : 'classes'} older than 5 months to Archive.`
          : 'No classes older than 5 months to archive.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Weekly Friday attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Save a topic, quick notes, slides, or replay link on any class. Swipe left to archive or right to delete on mobile.
          </p>
        </div>

        <button
          type="button"
          onClick={isAdmin ? onOpenNewSession : onOpenAdmin}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer no-print"
        >
          <Plus className="w-4 h-4" />
          <span>{isAdmin ? 'Add week' : 'Manage in Admin'}</span>
        </button>
      </div>

      {isAdmin && olderSessions.length > 0 && onArchiveOlder && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-900">
            <Archive className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>{olderSessions.length}</strong>{' '}
              {olderSessions.length === 1 ? 'class is' : 'classes are'} older than 5 months. Archive to keep them safely for future reference without cluttering active progress.
            </span>
          </div>
          <button
            type="button"
            disabled={archivingOlder}
            onClick={handleArchiveOlder}
            className="h-9 px-3.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {archivingOlder
              ? 'Archiving...'
              : `Archive old classes (${olderSessions.length})`}
          </button>
        </div>
      )}

      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div>
            <div className="text-sm font-medium text-slate-900">Generate a month&apos;s Friday weeks</div>
            <div className="text-xs text-slate-500">
              Automatically adds every Friday date (First, Second, Third, Fourth Week) for the chosen month.
            </div>
            {genStatus && (
              <div className="mt-1 text-xs font-medium text-teal-700">{genStatus}</div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
              aria-label="Select month to generate Fridays"
              className="h-9 px-2.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>{generating ? 'Adding...' : 'Add Fridays'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Overall Across Active Weeks */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-x-0 sm:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Average across weeks</div>
          <div className="mt-1.5 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {formatPercent(overall.averageSessionPercent)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {activeSessions.length} active Friday {activeSessions.length === 1 ? 'week' : 'weeks'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Total check-ins</div>
          <div className="mt-1.5 font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
            {overall.presentSlots}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            of {overall.totalSlots} attendance slots
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Total absences</div>
          <div className="mt-1.5 font-mono text-3xl font-semibold text-red-700 tabular-nums">
            {overall.absentSlots}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {overall.totalSlots > 0
              ? `${formatPercent((overall.absentSlots / overall.totalSlots) * 100)} of all slots`
              : '—'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Unmarked slots</div>
          <div className="mt-1.5 font-mono text-3xl font-semibold text-slate-700 tabular-nums">
            {overall.unmarkedSlots}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            pending roll call
          </div>
        </div>
      </div>

      {/* Per-session bar comparison */}
      {sessionRows.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Attendance rate by week
            </h2>
            <span className="text-xs text-slate-500">
              Calculated out of {activeStudents.length} active members
            </span>
          </div>

          <div className="space-y-4">
            {sessionRows.map(({ session, stats }) => {
              const presentWidth = stats.total > 0 ? (stats.present / stats.total) * 100 : 0;
              const absentWidth = stats.total > 0 ? (stats.absent / stats.total) * 100 : 0;
              return (
                <div key={session.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenSession(session.id)}
                        className="font-medium text-slate-900 hover:text-teal-700 truncate cursor-pointer text-left"
                      >
                        {session.title}
                      </button>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {formatDateWithDay(session.date)}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-3 shrink-0">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {stats.present} present · {stats.absent} absent
                        {stats.unmarked > 0 ? ` · ${stats.unmarked} unmarked` : ''}
                      </span>
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums w-14 text-right">
                        {formatPercent(stats.attendancePercent)}
                      </span>
                    </div>
                  </div>
                  <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden flex">
                    <div
                      className="h-full bg-teal-700 transition-[width] duration-200"
                      style={{ width: `${presentWidth}%` }}
                      title={`Present: ${stats.present}`}
                    />
                    <div
                      className="h-full bg-red-600 transition-[width] duration-200"
                      style={{ width: `${absentWidth}%` }}
                      title={`Absent: ${stats.absent}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Weeks List with inline Notes & Links + Swipe actions */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Active classes & lesson notes ({sessionRows.length})
          </h2>
          {notesMsg && (
            <span className="text-xs font-medium text-emerald-700">{notesMsg}</span>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {sessionRows.length === 0 ? (
            <p className="py-10 px-5 text-center text-sm text-slate-500">
              No active classes. Restore a class from the Archive tab or add a new week.
            </p>
          ) : (
            sessionRows.map(({ session, stats }) => {
              const isEditingNotes = notesForId === session.id;
              const safeResource = normalizeSafeUrl(session.resourceUrl);
              const safeRecording = normalizeSafeUrl(session.recordingUrl);
              const hasNotes = Boolean(
                session.topic?.trim() || session.notes?.trim() || safeResource || safeRecording
              );

              return (
                <SwipeableRow
                  key={session.id}
                  disabled={!isAdmin || isEditingNotes || confirmDeleteId === session.id}
                  onSwipeLeft={
                    isAdmin && onArchiveSession
                      ? () => {
                          void onArchiveSession(session.id);
                        }
                      : undefined
                  }
                  onSwipeRight={
                    isAdmin && state.sessions.length > 1
                      ? () => setConfirmDeleteId(session.id)
                      : undefined
                  }
                >
                  <div
                    className={`px-5 py-4 ${
                      session.id === activeSessionId ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{session.title}</span>
                          {session.locked && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                              Locked
                            </span>
                          )}
                          <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                            {formatPercent(stats.attendancePercent)} ({stats.present}/{stats.total})
                          </span>
                        </div>

                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatDateWithDay(session.date)} · {session.startTime}–{session.endTime} ·{' '}
                          {session.location}
                        </div>

                        {hasNotes && !isEditingNotes && (
                          <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            {session.topic && (
                              <span className="text-slate-800 font-medium">
                                Topic: {session.topic}
                              </span>
                            )}
                            {safeResource && (
                              <a
                                href={safeResource}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Slides</span>
                              </a>
                            )}
                            {safeRecording && (
                              <a
                                href={safeRecording}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900"
                              >
                                <PlayCircle className="w-3 h-3" />
                                <span>Replay</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => onOpenSession(session.id)}
                          className="h-8 px-3 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                        >
                          Open
                        </button>

                        {isAdmin && onSaveNotes && (
                          <button
                            type="button"
                            onClick={() => openNotesEditor(session)}
                            className={`inline-flex items-center gap-1 h-8 px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                              isEditingNotes
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{hasNotes ? 'Edit notes' : 'Add notes'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            isAdmin ? onToggleLock(session.id, !session.locked) : onOpenAdmin()
                          }
                          aria-label={
                            session.locked ? `Unlock ${session.title}` : `Lock ${session.title}`
                          }
                          title={session.locked ? 'Unlock week' : 'Lock week'}
                          className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {session.locked ? (
                            <Unlock className="w-4 h-4" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </button>

                        {isAdmin && onArchiveSession && (
                          <button
                            type="button"
                            onClick={() => onArchiveSession(session.id)}
                            aria-label={`Archive ${session.title}`}
                            title="Archive class"
                            className="p-1.5 text-slate-400 hover:text-amber-700 cursor-pointer"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        )}

                        {isAdmin &&
                          state.sessions.length > 1 &&
                          (confirmDeleteId === session.id ? (
                            <span className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteSession(session.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(session.id)}
                              aria-label={`Delete ${session.title}`}
                              title="Delete class"
                              className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Inline Lesson Vault Editor */}
                    {isAdmin && isEditingNotes && (
                      <div className="mt-4 pt-4 border-t border-slate-200 space-y-3" data-no-swipe>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Class topic
                            </label>
                            <input
                              type="text"
                              maxLength={120}
                              value={notesDraft.topic}
                              onChange={(e) =>
                                setNotesDraft((prev) => ({ ...prev, topic: e.target.value }))
                              }
                              placeholder="e.g., Core strength & endurance drills"
                              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Slides / Resource link (optional)
                            </label>
                            <input
                              type="url"
                              maxLength={500}
                              value={notesDraft.resourceUrl}
                              onChange={(e) =>
                                setNotesDraft((prev) => ({ ...prev, resourceUrl: e.target.value }))
                              }
                              placeholder="https://drive.google.com/..."
                              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Quick summary / takeaway notes
                            </label>
                            <textarea
                              rows={2}
                              maxLength={2000}
                              value={notesDraft.notes}
                              onChange={(e) =>
                                setNotesDraft((prev) => ({ ...prev, notes: e.target.value }))
                              }
                              placeholder="Key points covered or homework for next Friday..."
                              className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 resize-y"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Replay / Recording link (optional)
                            </label>
                            <input
                              type="url"
                              maxLength={500}
                              value={notesDraft.recordingUrl}
                              onChange={(e) =>
                                setNotesDraft((prev) => ({
                                  ...prev,
                                  recordingUrl: e.target.value,
                                }))
                              }
                              placeholder="https://meet.google.com/... or Drive replay link"
                              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                            />
                            <div className="mt-2.5 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setNotesForId(null)}
                                className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingNotes}
                                onClick={() => handleSaveNotes(session.id)}
                                className="h-9 px-4 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                              >
                                {savingNotes ? 'Saving...' : 'Save notes'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </SwipeableRow>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
