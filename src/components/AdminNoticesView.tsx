import { useState, type FormEvent } from 'react';
import { Megaphone, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import type { Announcement } from '../types/attendance';

interface AdminNoticesViewProps {
  announcements: Announcement[];
  onCreate: (payload: { title: string; body: string; pinned: boolean }) => Promise<boolean>;
  onUpdate: (
    id: string,
    payload: { title?: string; body?: string; pinned?: boolean }
  ) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminNoticesView({
  announcements,
  onCreate,
  onUpdate,
  onDelete,
}: AdminNoticesViewProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(true);
  const [posting, setPosting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editPinned, setEditPinned] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handlePost = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || posting) return;
    setPosting(true);
    const ok = await onCreate({
      title: title.trim(),
      body: body.trim(),
      pinned,
    });
    setPosting(false);
    if (ok) {
      setTitle('');
      setBody('');
      setPinned(true);
    }
  };

  const startEdit = (item: Announcement) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditBody(item.body);
    setEditPinned(item.pinned);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (id: string) => {
    if (editTitle.trim().length < 2) return;
    setSavingId(id);
    const ok = await onUpdate(id, {
      title: editTitle.trim(),
      body: editBody.trim(),
      pinned: editPinned,
    });
    setSavingId(null);
    if (ok) setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Post a new notice */}
      <form
        onSubmit={handlePost}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 inline-flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <span>Post a notice</span>
          </h2>
          <p className="text-xs text-slate-500">
            Share reminders, schedule changes, or what to bring next Friday. Pinned notices appear first on the Attendance page.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="notice-title"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Title
            </label>
            <input
              id="notice-title"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Bring your training kit this Friday"
              className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div>
            <label
              htmlFor="notice-body"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Message (optional)
            </label>
            <textarea
              id="notice-body"
              rows={3}
              maxLength={800}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write a short, clear reminder for everyone..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700 resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
              />
              <span>Pin to top of Attendance page</span>
            </label>

            <button
              type="submit"
              disabled={posting || title.trim().length < 2}
              className="h-10 px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer transition-colors"
            >
              {posting ? 'Posting...' : 'Post notice'}
            </button>
          </div>
        </div>
      </form>

      {/* Posted notices */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Posted notices ({announcements.length})
          </h2>
        </div>

        {announcements.length === 0 ? (
          <p className="py-10 px-6 text-sm text-slate-500 text-center">
            No notices posted yet. Use the form above to share an update with everyone.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {announcements.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div key={item.id} className="px-6 py-4">
                  {isEditing ? (
                    <div className="space-y-3">
                      <input
                        type="text"
                        maxLength={100}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        aria-label="Edit notice title"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                      <textarea
                        rows={3}
                        maxLength={800}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        aria-label="Edit notice message"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 resize-y"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editPinned}
                            onChange={(e) => setEditPinned(e.target.checked)}
                            className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
                          />
                          <span>Pinned</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingId === item.id || editTitle.trim().length < 2}
                            onClick={() => handleSaveEdit(item.id)}
                            className="h-9 px-4 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                          >
                            {savingId === item.id ? 'Saving...' : 'Save changes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.pinned && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                              <Pin className="w-3 h-3" aria-hidden="true" />
                              <span>Pinned</span>
                            </span>
                          )}
                          <h3 className="font-semibold text-slate-900">{item.title}</h3>
                        </div>
                        {item.body && (
                          <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                            {item.body}
                          </p>
                        )}
                        <div className="text-xs text-slate-400 tabular-nums pt-0.5">
                          Updated {formatDateTime(item.updatedAt || item.createdAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdate(item.id, { pinned: !item.pinned })}
                          title={item.pinned ? 'Unpin notice' : 'Pin notice'}
                          className={`inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                            item.pinned
                              ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {item.pinned ? (
                            <>
                              <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Unpin</span>
                            </>
                          ) : (
                            <>
                              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pin</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label={`Edit ${item.title}`}
                          className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        {confirmDeleteId === item.id ? (
                          <span className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDelete(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="font-semibold text-red-700 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
