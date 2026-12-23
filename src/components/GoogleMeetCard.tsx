import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, ExternalLink, Link2, Trash2, Video } from 'lucide-react';
import type { TrainingSession } from '../types/attendance';

interface GoogleMeetCardProps {
  session: TrainingSession;
  isAdmin: boolean;
  onSaveMeet: (
    sessionId: string,
    payload: { meetUrl: string | null; meetCode: string | null }
  ) => Promise<boolean>;
}

/**
 * Accepts either a full https://meet.google.com/... URL, http://meet.google.com/...,
 * or a bare Meet code such as "abc-defg-hij".
 */
function parseMeetLinkOrCode(raw: string): { meetUrl: string; meetCode: string | null } | null {
  const input = raw.trim();
  if (!input) return null;

  if (/^[a-zA-Z]{3}-?[a-zA-Z]{4}-?[a-zA-Z]{3}$/.test(input)) {
    const clean = input.toLowerCase().replace(/-/g, '');
    const formatted = `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7, 10)}`;
    return {
      meetUrl: `https://meet.google.com/${formatted}`,
      meetCode: formatted,
    };
  }

  const candidate = /^meet\.google\.com\//i.test(input) ? `https://${input}` : input;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      parsed.hostname !== 'meet.google.com'
    ) {
      return null;
    }
    parsed.protocol = 'https:';
    const code = parsed.pathname.replace(/^\//, '').split('/')[0] || null;
    return {
      meetUrl: parsed.toString(),
      meetCode: code,
    };
  } catch {
    return null;
  }
}

export function GoogleMeetCard({ session, isAdmin, onSaveMeet }: GoogleMeetCardProps) {
  const [copiedWhich, setCopiedWhich] = useState<'link' | 'code' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setConfirmRemove(false);
    setNotice(null);
    setManualInput('');
  }, [session.id]);

  const copyText = async (value: string, which: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedWhich(which);
    setTimeout(() => setCopiedWhich(null), 2000);
  };

  const handleSaveManual = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseMeetLinkOrCode(manualInput);
    if (!parsed) {
      setNotice({
        ok: false,
        text: 'Enter a Google Meet link (https://meet.google.com/...) or a meeting code like abc-defg-hij.',
      });
      return;
    }
    setSavingManual(true);
    setNotice(null);
    const ok = await onSaveMeet(session.id, parsed);
    setSavingManual(false);
    if (ok) {
      setManualInput('');
      setNotice({
        ok: true,
        text: `Google Meet link saved for ${session.title}.`,
      });
    }
  };

  const handleRemoveMeet = async () => {
    setNotice(null);
    const ok = await onSaveMeet(session.id, { meetUrl: null, meetCode: null });
    setConfirmRemove(false);
    if (ok) {
      setNotice({ ok: true, text: `Google Meet link removed from ${session.title}.` });
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      {session.meetUrl ? (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700">
              <Video className="w-4 h-4" aria-hidden="true" />
              <span>Meeting ready for {session.title}</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Open Google Meet to join the live class
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Tap the button below to launch the meeting directly in the Google Meet app on your phone, or join online in your web browser.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-slate-500">Meeting link</div>
              <a
                href={session.meetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block font-mono text-sm font-medium text-teal-800 hover:underline truncate"
              >
                {session.meetUrl}
              </a>
              {session.meetCode && (
                <div className="text-xs text-slate-600">
                  Meeting code:{' '}
                  <span className="font-mono font-semibold text-slate-900 select-all">
                    {session.meetCode}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={session.meetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Join Google Meet</span>
              </a>
              <button
                type="button"
                onClick={() => copyText(session.meetUrl!, 'link')}
                className="inline-flex items-center gap-1.5 h-11 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {copiedWhich === 'link' ? (
                  <Check className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedWhich === 'link' ? 'Copied link' : 'Copy link'}</span>
              </button>
              {session.meetCode && (
                <button
                  type="button"
                  onClick={() => copyText(session.meetCode!, 'code')}
                  className="inline-flex items-center gap-1.5 h-11 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {copiedWhich === 'code' ? (
                    <Check className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedWhich === 'code' ? 'Copied code' : 'Copy code'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2 py-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
            <Video className="w-4 h-4" aria-hidden="true" />
            <span>No meeting link yet for {session.title}</span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Google Meet link not posted yet
          </h2>
          <p className="text-sm text-slate-600 max-w-xl">
            {isAdmin
              ? 'Paste a Google Meet link or meeting code below to publish it on the open site for everyone.'
              : 'Once your Admin posts the Google Meet link or code for this week, it will appear right here so you can jump straight into the meeting.'}
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.ok ? 'status' : 'alert'}
          className={`px-4 py-3 rounded-lg border text-xs font-medium ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {isAdmin && (
        <div className="pt-5 border-t border-slate-200 space-y-4">
          <div className="text-xs font-semibold text-slate-700">
            Admin: Post or update Google Meet link for {session.title}
          </div>

          <form onSubmit={handleSaveManual} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Paste Google Meet link or code (e.g., abc-defg-hij)"
                aria-label="Google Meet link or code"
                className="w-full h-11 pl-9 pr-3 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <button
              type="submit"
              disabled={savingManual || !manualInput.trim()}
              className="h-11 px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {savingManual ? 'Saving...' : session.meetUrl ? 'Update link' : 'Save link'}
            </button>
          </form>

          {session.meetUrl &&
            (confirmRemove ? (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-950">
                  Remove the Google Meet link from {session.title}? Members will no longer see the Join Google Meet button.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRemoveMeet}
                    className="h-8 px-3 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
                  >
                    Confirm remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove link</span>
                </button>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
