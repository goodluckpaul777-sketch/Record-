import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, ExternalLink, Link2, LogOut, Plus, Trash2, Video } from 'lucide-react';
import type { TrainingSession } from '../types/attendance';
import {
  clearCachedGoogleToken,
  createGoogleMeetSpace,
  getCachedGoogleToken,
  initGoogleAuth,
  signInWithGoogleForMeet,
  signOutOfGoogle,
} from '../lib/googleMeetAuth';

interface GoogleMeetCardProps {
  session: TrainingSession;
  isAdmin: boolean;
  onSaveMeet: (
    sessionId: string,
    payload: { meetUrl: string | null; meetCode: string | null }
  ) => Promise<boolean>;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

/**
 * Accepts either a full https://meet.google.com/... URL or a bare Meet code
 * such as "abc-defg-hij" (or "meet.google.com/abc-defg-hij").
 */
function parseMeetLinkOrCode(raw: string): { meetUrl: string; meetCode: string | null } | null {
  const input = raw.trim();
  if (!input) return null;

  // Bare meeting code like "abc-defg-hij" or "abcdefghij"
  if (/^[a-zA-Z]{3}-?[a-zA-Z]{4}-?[a-zA-Z]{3}$/.test(input)) {
    const clean = input.toLowerCase().replace(/-/g, '');
    const formatted = `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7, 10)}`;
    return {
      meetUrl: `https://meet.google.com/${formatted}`,
      meetCode: formatted,
    };
  }

  // Handle "meet.google.com/abc-defg-hij" missing protocol
  const candidate = /^meet\.google\.com\//i.test(input) ? `https://${input}` : input;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'meet.google.com') {
      return null;
    }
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
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() => getCachedGoogleToken());
  const [signingIn, setSigningIn] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copiedWhich, setCopiedWhich] = useState<'link' | 'code' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [manualInput, setManualInput] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'replace' | 'remove' | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    setConfirmAction(null);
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

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setNotice(null);
    try {
      const res = await signInWithGoogleForMeet();
      setGoogleUser(res.user);
      setGoogleToken(res.accessToken);
    } catch {
      setNotice({
        ok: false,
        text: 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutOfGoogle();
    setGoogleUser(null);
    setGoogleToken(null);
    setConfirmAction(null);
  };

  const handleCreateMeet = async () => {
    if (!googleToken || creating) return;
    setCreating(true);
    setNotice(null);
    try {
      const space = await createGoogleMeetSpace(googleToken);
      const saved = await onSaveMeet(session.id, {
        meetUrl: space.meetingUri,
        meetCode: space.meetingCode || null,
      });
      if (saved) {
        setNotice({
          ok: true,
          text: `Google Meet link created and posted for ${session.title}.`,
        });
      }
      setConfirmAction(null);
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 401 || status === 403) {
        clearCachedGoogleToken();
        setGoogleToken(null);
      }
      setNotice({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'Could not create a Google Meet link right now. Please try again.',
      });
    } finally {
      setCreating(false);
    }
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
    setConfirmAction(null);
    if (ok) {
      setNotice({ ok: true, text: `Google Meet link removed from ${session.title}.` });
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      {/* Main public Join area */}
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
              ? 'Paste a Google Meet link or meeting code below, or sign in with Google to create a new link for this week.'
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

      {/* Admin Controls: paste link/code OR create directly with Google */}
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

          {confirmAction ? (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-amber-950">
                {confirmAction === 'replace'
                  ? `Replace the current Google Meet link for ${session.title} with a brand-new link from Google?`
                  : `Remove the Google Meet link from ${session.title}? Members will no longer see the Join Google Meet button.`}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={creating}
                  onClick={confirmAction === 'replace' ? handleCreateMeet : handleRemoveMeet}
                  className={`h-8 px-3 text-xs font-medium text-white rounded-md cursor-pointer disabled:opacity-50 ${
                    confirmAction === 'remove'
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-teal-700 hover:bg-teal-800'
                  }`}
                >
                  {confirmAction === 'replace'
                    ? creating
                      ? 'Creating...'
                      : 'Confirm replace'
                    : 'Confirm remove'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {!googleToken ? (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={signingIn}
                    className="inline-flex items-center gap-2.5 h-10 px-4 text-sm font-medium text-[#1f1f1f] bg-white border border-[#747775] hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <GoogleLogoSvg />
                    <span>{signingIn ? 'Signing in...' : 'Create link with Google'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => {
                      if (session.meetUrl) {
                        setConfirmAction('replace');
                      } else {
                        void handleCreateMeet();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {creating
                        ? 'Creating Meet link...'
                        : session.meetUrl
                        ? 'Generate new Google Meet link'
                        : 'Generate Google Meet link'}
                    </span>
                  </button>
                )}

                {session.meetUrl && (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('remove')}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove link</span>
                  </button>
                )}
              </div>

              {googleToken && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {googleUser?.email && <span className="truncate max-w-[200px]">{googleUser.email}</span>}
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
