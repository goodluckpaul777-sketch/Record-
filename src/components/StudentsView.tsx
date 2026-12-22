import { useState, type FormEvent } from 'react';
import { Pencil, Phone, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import type { AttendanceState, Student } from '../types/attendance';
import { calculateStudentStats, formatPercent, formatTelHref } from '../utils/calculations';

interface StudentsViewProps {
  state: AttendanceState;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onAddStudent: (payload: {
    name: string;
    role: string;
    email: string;
    phone?: string;
  }) => Promise<boolean>;
  onUpdateStudent: (
    studentId: string,
    payload: { name: string; role: string; email: string; phone?: string }
  ) => Promise<boolean>;
  onDeleteStudent: (studentId: string) => Promise<boolean>;
  onResetDemo: () => Promise<boolean>;
}

export function StudentsView({
  state,
  isAdmin,
  onOpenAdmin,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onResetDemo,
}: StudentsViewProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('Group A');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ name: '', role: '', phone: '', email: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onAddStudent({
        name: name.trim(),
        role: role.trim() || 'General',
        phone: phone.trim(),
        email: email.trim(),
      });
      if (ok) {
        setName('');
        setPhone('');
        setEmail('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (student: Student) => {
    setEditingId(student.id);
    setEditDraft({
      name: student.name,
      role: student.role,
      phone: student.phone ?? '',
      email: student.email,
    });
  };

  const saveEdit = async (studentId: string) => {
    if (!editDraft.name.trim()) return;
    const ok = await onUpdateStudent(studentId, {
      name: editDraft.name.trim(),
      role: editDraft.role.trim() || 'General',
      phone: editDraft.phone.trim(),
      email: editDraft.email.trim(),
    });
    if (ok) setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Students ({state.students.length})
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View attendance percentages for every enrolled trainee. Adding or removing members is protected in the Admin Portal.
          </p>
        </div>

        <div className="no-print">
          {isAdmin ? (
            confirmReset ? (
              <div className="inline-flex items-center gap-2 text-sm">
                <span className="text-slate-600">Restore 10 sample students & current month&apos;s Friday weeks?</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onResetDemo();
                    setConfirmReset(false);
                  }}
                  className="font-medium text-red-700 hover:text-red-900 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset sample data</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Manage in Admin Portal</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Student Form (Admin only) */}
      {isAdmin && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end no-print"
        >
          <div className="md:col-span-3">
            <label htmlFor="new-student-name" className="block text-xs font-medium text-slate-600 mb-1">
              Full name
            </label>
            <input
              id="new-student-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Tunde Bakare"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="new-student-group" className="block text-xs font-medium text-slate-600 mb-1">
              Group / section
            </label>
            <input
              id="new-student-group"
              type="text"
              maxLength={40}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Group A"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="new-student-phone" className="block text-xs font-medium text-slate-600 mb-1">
              Phone number
            </label>
            <input
              id="new-student-phone"
              type="tel"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555-0100"
              className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="new-student-email" className="block text-xs font-medium text-slate-600 mb-1">
              Email (optional)
            </label>
            <input
              id="new-student-email"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add student</span>
            </button>
          </div>
        </form>
      )}

      {/* Roster Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-5 pr-2 w-10">#</th>
                <th className="py-3 px-3">Student name</th>
                <th className="py-3 px-3">Group</th>
                <th className="py-3 px-3">Phone</th>
                <th className="py-3 px-3">Email</th>
                <th className="py-3 px-3 text-right">Attended</th>
                <th className="py-3 px-3 text-right">Absent</th>
                <th className="py-3 px-3 text-right">Overall %</th>
                {isAdmin && <th className="py-3 pl-3 pr-5 text-right no-print">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {state.students.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="py-12 px-5 text-center text-slate-500">
                    No students yet. Add trainees from the Admin Portal.
                  </td>
                </tr>
              ) : (
                state.students.map((student, idx) => {
                  const stats = calculateStudentStats(student.id, state.sessions);
                  const isEditing = editingId === student.id && isAdmin;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pl-5 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, name: e.target.value }))
                            }
                            aria-label="Edit student name"
                            className="h-8 px-2 text-sm border border-teal-700 rounded-md w-full max-w-[220px]"
                          />
                        ) : (
                          <span className="font-semibold text-slate-900">{student.name}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDraft.role}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, role: e.target.value }))
                            }
                            aria-label="Edit student group"
                            className="h-8 px-2 text-sm border border-slate-300 rounded-md w-28"
                          />
                        ) : (
                          student.role
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="tel"
                            value={editDraft.phone}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, phone: e.target.value }))
                            }
                            aria-label="Edit student phone"
                            className="h-8 px-2 text-xs font-mono border border-slate-300 rounded-md w-36"
                          />
                        ) : student.phone ? (
                          <a
                            href={formatTelHref(student.phone)}
                            className="inline-flex items-center gap-1.5 font-mono text-teal-700 hover:text-teal-900 tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{student.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500">
                        {isEditing ? (
                          <input
                            type="email"
                            value={editDraft.email}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, email: e.target.value }))
                            }
                            aria-label="Edit student email"
                            className="h-8 px-2 text-xs border border-slate-300 rounded-md w-48"
                          />
                        ) : (
                          student.email || '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums">
                        {stats.present}/{stats.sessionsTotal}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-red-700 tabular-nums">
                        {stats.absent}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatPercent(stats.attendancePercent)}
                      </td>
                      {isAdmin && (
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap no-print">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => saveEdit(student.id)}
                                className="font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : confirmDeleteId === student.id ? (
                            <div className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteStudent(student.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="font-medium text-red-700 hover:text-red-900 cursor-pointer"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => startEdit(student)}
                                aria-label={`Edit ${student.name}`}
                                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(student.id)}
                                aria-label={`Remove ${student.name}`}
                                className="text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
