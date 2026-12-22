import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, ExternalLink, Printer, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { AttendanceState, TrainingSession } from '../types/attendance';
import { buildCsvExport, buildTextSummary, formatDateWithDay } from '../utils/calculations';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  state: AttendanceState;
  activeSession: TrainingSession | null;
  isAdmin: boolean;
  adminCodes: Record<string, string>;
  onOpenSelfCheckIn: (sessionId: string) => void;
  onOpenAdmin: () => void;
  onToggleRequireCode: (sessionId: string, requireAccessCode: boolean) => Promise<boolean>;
  onRegenerateCode: (sessionId: string) => Promise<string | null>;
}

type ShareMode = 'roster' | 'checkin' | 'video';

export function ShareModal({
  open,
  onClose,
  state,
  activeSession,
  isAdmin,
  adminCodes,
  onOpenSelfCheckIn,
  onOpenAdmin,
  onToggleRequireCode,
  onRegenerateCode,
}: ShareModalProps) {
  const [mode, setMode] = useState<ShareMode>('checkin');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    activeSession?.id ?? state.sessions[0]?.id ?? ''
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const effectiveSessionId = useMemo(() => {
    if (state.sessions.some((s) => s.id === selectedSessionId)) return selectedSessionId;
    return activeSession?.id ?? state.sessions[0]?.id ?? '';
  }, [activeSession?.id, selectedSessionId, state.sessions]);

  const targetSession = state.sessions.find((s) => s.id === effectiveSessionId) ?? null;
  const targetCode = targetSession ? adminCodes[targetSession.id] : undefined;

  const shareUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    const params = new URLSearchParams();
    if (effectiveSessionId) params.set('session', effectiveSessionId);
    if (mode === 'checkin') params.set('mode', 'checkin');
    if (mode === 'video') params.set('mode', 'video');
    const query = params.toString();
    return query ? `${base}?${query}` : base;
  }, [effectiveSessionId, mode]);

  if (!open) return null;

  const handleCopy = async (text: string, which: 'link' | 'code' | 'summary') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    if (which === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else if (which === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvExport(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = state.programName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `${safeName || 'attendance'}-report.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div>
            <h2 id="share-modal-title" className="font-display text-lg font-semibold text-slate-900">
              Share attendance access
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Share a live link or QR code. Check-in codes stay private inside the Admin Portal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 -mt-1 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode selector */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('checkin')}
              className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'checkin'
                  ? 'bg-white text-slate-900 border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Self check-in
            </button>
            <button
              type="button"
              onClick={() => setMode('video')}
              className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'video'
                  ? 'bg-white text-slate-900 border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google Meet
            </button>
            <button
              type="button"
              onClick={() => setMode('roster')}
              className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'roster'
                  ? 'bg-white text-slate-900 border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Full roster
            </button>
          </div>

          {/* Target week picker */}
          <div>
            <label htmlFor="share-session-select" className="block text-sm font-medium text-slate-700 mb-1.5">
              Target week
            </label>
            <select
              id="share-session-select"
              value={effectiveSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            >
              {state.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({formatDateWithDay(s.date)})
                </option>
              ))}
            </select>
          </div>

          {/* Private Session Check-In Code */}
          {mode === 'checkin' && targetSession && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  <span>Weekly check-in code</span>
                </div>
                {isAdmin && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={targetSession.requireAccessCode}
                      onChange={(e) => onToggleRequireCode(targetSession.id, e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                    />
                    <span>Require code</span>
                  </label>
                )}
              </div>

              {isAdmin && targetCode ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-base sm:text-lg font-semibold tracking-wider text-slate-900 tabular-nums select-all">
                    {targetCode}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(targetCode, 'code')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRegenerateCode(targetSession.id)}
                      aria-label="Generate new code"
                      className="p-1.5 text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>The weekly training code is hidden here and kept inside the Admin Portal.</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                  >
                    Open Admin Portal
                  </button>
                </div>
              )}
            </div>
          )}

          {/* QR Code + Link */}
          <div className="flex flex-col sm:flex-row items-center gap-6 pt-1">
            <div className="p-3 bg-white border border-slate-200 rounded-lg shrink-0">
              <QRCodeSVG value={shareUrl} size={132} level="M" includeMargin={false} />
            </div>

            <div className="flex-1 w-full space-y-3">
              <p className="text-sm text-slate-600">
                {mode === 'checkin'
                  ? 'Members scan this QR code, enter the weekly code shared by the Admin, and tap Present or Absent.'
                  : mode === 'video'
                  ? 'Members open this link or scan the QR code to go straight to this Friday week’s Google Meet link.'
                  : 'Anyone with this link can open the attendance sheet, enter the weekly code to mark themselves, and see who is present or absent.'}
              </p>

              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="Shareable link"
                  className="flex-1 min-w-0 h-10 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(shareUrl, 'link')}
                  className="inline-flex items-center gap-1.5 px-3.5 h-10 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              {mode === 'checkin' && effectiveSessionId && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSelfCheckIn(effectiveSessionId);
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview student check-in screen</span>
                </button>
              )}
            </div>
          </div>

          {/* Export / Print / Text report */}
          <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
            {targetSession && (
              <button
                type="button"
                onClick={() => handleCopy(buildTextSummary(state, targetSession), 'summary')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedSummary ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSummary ? 'Summary copied' : 'Copy text summary'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setTimeout(() => window.print(), 150);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print sheet</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
