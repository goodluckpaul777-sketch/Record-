import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

interface SessionFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultSessionNumber: number;
  onSubmit: (payload: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string;
  }) => Promise<void>;
}

function nextFridayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = (5 - day + 7) % 7;
  now.setDate(now.getDate() + diff);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];

function defaultWeekTitle(num: number): string {
  const ord = ORDINALS[num - 1] ?? `Week ${num}`;
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long' });
  return ORDINALS[num - 1] ? `${ord} Week — ${monthName}` : `${ord} — ${monthName}`;
}

export function SessionFormModal({
  open,
  onClose,
  defaultSessionNumber,
  onSubmit,
}: SessionFormModalProps) {
  const [title, setTitle] = useState(defaultWeekTitle(defaultSessionNumber));
  const [date, setDate] = useState(nextFridayIso());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [location, setLocation] = useState('Training Hall B');
  const [instructor, setInstructor] = useState('David Adeyemi');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        date,
        startTime,
        endTime,
        location: location.trim() || 'Main Training Room',
        instructor: instructor.trim() || 'Instructor',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-session-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="new-session-title" className="font-display text-lg font-semibold text-slate-900">
            New training week
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label htmlFor="session-title" className="block text-sm font-medium text-slate-700 mb-1">
              Week title
            </label>
            <input
              id="session-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              placeholder="e.g., First Week — December"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="session-date" className="block text-sm font-medium text-slate-700 mb-1">
                Friday date
              </label>
              <input
                id="session-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div>
              <label htmlFor="session-start" className="block text-sm font-medium text-slate-700 mb-1">
                Start
              </label>
              <input
                id="session-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-10 px-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div>
              <label htmlFor="session-end" className="block text-sm font-medium text-slate-700 mb-1">
                End
              </label>
              <input
                id="session-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-10 px-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="session-location" className="block text-sm font-medium text-slate-700 mb-1">
                Location
              </label>
              <input
                id="session-location"
                type="text"
                maxLength={80}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                placeholder="Room or link"
              />
            </div>
            <div>
              <label htmlFor="session-instructor" className="block text-sm font-medium text-slate-700 mb-1">
                Instructor
              </label>
              <input
                id="session-instructor"
                type="text"
                maxLength={80}
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                placeholder="Trainer name"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create week'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
