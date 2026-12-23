import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, PlayCircle, Video } from 'lucide-react';
import type { AttendanceState, TrainingSession } from '../types/attendance';
import { formatDateWithDay, getActiveSessions, normalizeSafeUrl } from '../utils/calculations';
import { GoogleMeetCard } from './GoogleMeetCard';

interface LiveVideoViewProps {
  state: AttendanceState;
  activeSession: TrainingSession;
  isAdmin: boolean;
  onSelectSession: (sessionId: string) => void;
  onSaveMeet: (
    sessionId: string,
    payload: { meetUrl: string | null; meetCode: string | null }
  ) => Promise<boolean>;
}

export function LiveVideoView({
  state,
  activeSession,
  isAdmin,
  onSelectSession,
  onSaveMeet,
}: LiveVideoViewProps) {
  const [copiedPage, setCopiedPage] = useState(false);
  const activeSessions = useMemo(() => getActiveSessions(state.sessions), [state.sessions]);

  const handleCopyPageLink = async () => {
    const base =
      typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    const link = `${base}?session=${encodeURIComponent(activeSession.id)}&mode=video`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = link;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedPage(true);
    setTimeout(() => setCopiedPage(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm text-slate-500">
            {state.programName} · Google Meet
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {activeSession.title}
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {formatDateWithDay(activeSession.date)} · {activeSession.startTime}–{activeSession.endTime}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeSessions.length > 1 && (
            <select
              aria-label="Choose training week"
              value={activeSession.id}
              onChange={(e) => onSelectSession(e.target.value)}
              className="h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 max-w-[240px]"
            >
              {activeSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleCopyPageLink}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            {copiedPage ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
            <span>{copiedPage ? 'Link copied' : 'Share page'}</span>
          </button>
        </div>
      </div>

      {/* Focused Google Meet Card */}
      <GoogleMeetCard
        session={activeSession}
        isAdmin={isAdmin}
        onSaveMeet={onSaveMeet}
      />

      {/* Weekly Google Meet Links List */}
      {activeSessions.length > 1 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              All weekly meetings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any week to view its Google Meet link or jump straight into the meeting.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {activeSessions.map((s) => {
              const isSelected = s.id === activeSession.id;
              const safeReplay = normalizeSafeUrl(s.recordingUrl);
              return (
                <div
                  key={s.id}
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isSelected ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSession(s.id)}
                    className="text-left min-w-0 cursor-pointer"
                  >
                    <div className="font-semibold text-sm text-slate-900">{s.title}</div>
                    <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                      {formatDateWithDay(s.date)} · {s.startTime}–{s.endTime}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {safeReplay && (
                      <a
                        href={safeReplay}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>Replay</span>
                      </a>
                    )}
                    {s.meetUrl ? (
                      <>
                        {s.meetCode && (
                          <span className="font-mono text-xs text-slate-600 hidden sm:inline">
                            {s.meetCode}
                          </span>
                        )}
                        <a
                          href={s.meetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Join Meet</span>
                        </a>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-800 cursor-pointer whitespace-nowrap"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{isAdmin ? 'Add link' : 'No link yet'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
