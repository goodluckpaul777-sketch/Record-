import { useState } from 'react';
import { ChevronDown, ChevronUp, Megaphone, Pin } from 'lucide-react';
import type { Announcement } from '../types/attendance';

interface NoticeBoardProps {
  announcements: Announcement[];
}

function formatNoticeDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function NoticeBoard({ announcements }: NoticeBoardProps) {
  const [expanded, setExpanded] = useState(false);

  if (announcements.length === 0) return null;

  const visible = expanded ? announcements : announcements.slice(0, 1);
  const extraCount = announcements.length - 1;

  return (
    <section
      aria-label="Notice board"
      className="bg-white border border-teal-200/90 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-3 bg-teal-50/70 border-b border-teal-100 flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-800">
          <Megaphone className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
          <span>Notice Board</span>
        </div>
        {extraCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-950 cursor-pointer whitespace-nowrap"
          >
            <span>
              {expanded
                ? 'Show less'
                : `${extraCount} more ${extraCount === 1 ? 'notice' : 'notices'}`}
            </span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100">
        {visible.map((item) => (
          <article key={item.id} className="px-5 py-3.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {item.pinned && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                    <Pin className="w-3 h-3" aria-hidden="true" />
                    <span>Pinned</span>
                  </span>
                )}
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900">
                  {item.title}
                </h2>
              </div>
              <time
                dateTime={item.updatedAt || item.createdAt}
                className="text-xs text-slate-500 tabular-nums shrink-0"
              >
                {formatNoticeDate(item.updatedAt || item.createdAt)}
              </time>
            </div>
            {item.body && (
              <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                {item.body}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
