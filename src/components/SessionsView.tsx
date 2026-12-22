import { useMemo, useState } from 'react';
import { CalendarPlus, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import type { AttendanceState } from '../types/attendance';
import {
  calculateOverallStats,
  calculateSessionStats,
  formatDateWithDay,
  formatPercent,
} from '../utils/calculations';

interface SessionsViewProps {
  state: AttendanceState;
  activeSessionId: string;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onGenerateMonth: (year: number, month: number) => Promise<number | null>;
  onToggleLock: (sessionId: string, locked: boolean) => Promise<boolean>;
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
  onDeleteSession,
}: SessionsViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [monthValue, setMonthValue] = useState(currentMonthValue);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const studentIds = useMemo(() => state.students.map((s) => s.id), [state.students]);
  const overall = useMemo(() => calculateOverallStats(state), [state]);

  const sessionRows = useMemo(
    () =>
      state.sessions.map((session) => ({
        session,
        stats: calculateSessionStats(session, studentIds),
      })),
    [state.sessions, studentIds]
  );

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Weekly Friday attendance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Once-a-week training every Friday of the month — compare attendance across First, Second, Third, and Fourth Week.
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

      {/* Overall Across All Weeks */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-x-0 sm:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <div className="text-sm font-medium text-slate-500">Average across weeks</div>
          <div className="mt-1.5 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {formatPercent(overall.averageSessionPercent)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {state.sessions.length} Friday {state.sessions.length === 1 ? 'week' : 'weeks'}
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
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Attendance rate by week
          </h2>
          <span className="text-xs text-slate-500">
            Present percentage calculated out of {state.students.length} enrolled students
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

        <div className="flex items-center gap-5 pt-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2.5 bg-teal-700 rounded-[2px]" aria-hidden="true" />
            Present
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2.5 bg-red-600 rounded-[2px]" aria-hidden="true" />
            Absent
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2.5 bg-slate-200 rounded-[2px]" aria-hidden="true" />
            Unmarked
          </span>
        </div>
      </section>

      {/* Detailed table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-3">Week</th>
                <th className="py-3 px-3">Friday date & time</th>
                <th className="py-3 px-3">Location</th>
                <th className="py-3 px-3 text-right">Present</th>
                <th className="py-3 px-3 text-right">Absent</th>
                <th className="py-3 px-3 text-right">Unmarked</th>
                <th className="py-3 px-3 text-right">Attendance %</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sessionRows.map(({ session, stats }) => (
                <tr
                  key={session.id}
                  className={
                    session.id === activeSessionId
                      ? 'bg-teal-50/40'
                      : 'hover:bg-slate-50/80'
                  }
                >
                  <td className="py-3.5 pl-5 pr-3">
                    <div className="font-medium text-slate-900">{session.title}</div>
                    <div className="text-xs text-slate-500">{session.instructor}</div>
                  </td>
                  <td className="py-3.5 px-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    <div>{formatDateWithDay(session.date)}</div>
                    <div className="text-slate-400">
                      {session.startTime}–{session.endTime}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-slate-600">{session.location}</td>
                  <td className="py-3.5 px-3 text-right font-mono font-medium text-emerald-700 tabular-nums">
                    {stats.present}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono font-medium text-red-700 tabular-nums">
                    {stats.absent}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                    {stats.unmarked}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPercent(stats.attendancePercent)}
                  </td>
                  <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                    {session.locked ? 'Locked' : 'Open'}
                  </td>
                  <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap no-print">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenSession(session.id)}
                        className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => (isAdmin ? onToggleLock(session.id, !session.locked) : onOpenAdmin())}
                        aria-label={session.locked ? `Unlock ${session.title}` : `Lock ${session.title}`}
                        title={isAdmin ? (session.locked ? 'Unlock week' : 'Lock week') : 'Admin sign-in required'}
                        className="text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        {session.locked ? (
                          <Unlock className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                      </button>
                      {isAdmin && state.sessions.length > 1 && (
                        confirmDeleteId === session.id ? (
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteSession(session.id);
                                setConfirmDeleteId(null);
                              }}
                              className="font-medium text-red-700 hover:text-red-900 cursor-pointer"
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
                            className="text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
