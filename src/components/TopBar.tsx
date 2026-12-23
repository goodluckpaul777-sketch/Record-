import type { NavView } from '../types/attendance';
import { Lock, Share2 } from 'lucide-react';
import { COMPANY_LOGO_URL, COMPANY_NAME } from '../lib/brand';

interface TopBarProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  isAdmin: boolean;
  onOpenShare: () => void;
}

const NAV_ITEMS: { id: NavView; label: string }[] = [
  { id: 'attendance', label: 'Attendance' },
  { id: 'video', label: 'Google Meet' },
  { id: 'admin', label: 'Admin' },
];

export function TopBar({ activeView, onNavigate, isAdmin, onOpenShare }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 no-print">
      <div className="max-w-[1200px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          aria-label={COMPANY_NAME}
          className="inline-flex items-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 rounded"
        >
          <img
            src={COMPANY_LOGO_URL}
            alt={COMPANY_NAME}
            className="h-8 sm:h-11 w-auto max-w-[88px] sm:max-w-[180px] object-contain mix-blend-multiply"
          />
        </button>

        <nav className="flex items-center gap-2.5 sm:gap-8 min-w-0" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-5 text-[13px] sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 sm:gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-sm ${
                  isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.id === 'admin' && !isAdmin && (
                  <Lock className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                )}
                {item.id === 'video' ? (
                  <>
                    <span className="sm:hidden">Meet</span>
                    <span className="hidden sm:inline">Google Meet</span>
                  </>
                ) : (
                  <span>{item.label}</span>
                )}
                {isActive && (
                  <span
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-teal-700"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {isAdmin && (
          <div className="flex items-center shrink-0 justify-end">
            <button
              type="button"
              onClick={onOpenShare}
              aria-label="Share Code"
              className="inline-flex items-center gap-2 px-2.5 sm:px-3.5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Share Code</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
