import { useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarPlus,
  Check,
  Copy,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlock,
  Video,
} from 'lucide-react';
import type {
  AdminTab,
  Announcement,
  AttendanceState,
  AttendanceStatus,
  MemberPrivateDetails,
  Student,
  TrainingSession,
} from '../types/attendance';
import type { ConnectionState } from '../hooks/useAttendance';
import {
  calculateOverallStats,
  calculateSessionStats,
  calculateStudentStats,
  computeAgeFromDob,
  formatDateWithDay,
  formatPercent,
  formatShortDate,
  formatTelHref,
  getActiveSessions,
  getActiveStudents,
  getArchivedSessions,
  getArchivedStudents,
  normalizeSafeUrl,
} from '../utils/calculations';
import { LiveRollCallView } from './LiveRollCallView';
import { AbsenteesView } from './AbsenteesView';
import { SessionsView } from './SessionsView';
import { GoogleMeetCard } from './GoogleMeetCard';
import { SwipeableRow } from './SwipeableRow';
import { MemberProfileDrawer } from './MemberProfileDrawer';
import { AdminNoticesView } from './AdminNoticesView';
import { COMPANY_LOGO_URL, COMPANY_NAME } from '../lib/brand';

interface AdminPortalViewProps {
  state: AttendanceState;
  announcements: Announcement[];
  activeSession: TrainingSession | null;
  viewers: number;
  connection: ConnectionState;
  adminConfigured: boolean;
  isAdmin: boolean;
  adminLoaded: boolean;
  adminCodes: Record<string, string>;
  memberDetails: Record<string, MemberPrivateDetails>;
  verifiedCodes: Record<string, string>;
  onSelectSession: (sessionId: string) => void;
  onVerifyCode: (
    sessionId: string,
    code: string
  ) => Promise<{ ok: boolean; error?: string; trainingDate?: string; codeDateTag?: string }>;
  onClearVerifiedCode: (sessionId: string) => void;
  onOpenPublicAttendance: (sessionId: string) => void;
  onSaveMeet: (
    sessionId: string,
    payload: { meetUrl: string | null; meetCode: string | null }
  ) => Promise<boolean>;
  onSetupAdmin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onLoginAdmin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onLogoutAdmin: () => Promise<void>;
  onChangePasscode: (
    currentPasscode: string,
    newPasscode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onMark: (
    sessionId: string,
    studentId: string,
    status?: AttendanceStatus,
    note?: string,
    timestamp?: string | null
  ) => Promise<boolean>;
  onBulkMark: (sessionId: string, status: AttendanceStatus, onlyUnmarked: boolean) => Promise<boolean>;
  onAddStudent: (payload: {
    name: string;
    role: string;
    email: string;
    phone?: string;
    weight?: string;
    age?: string;
    dateOfBirth?: string;
  }) => Promise<boolean>;
  onUpdateStudent: (
    studentId: string,
    payload: {
      name: string;
      role: string;
      email: string;
      phone?: string;
      weight?: string;
      age?: string;
      dateOfBirth?: string;
    }
  ) => Promise<boolean>;
  onSetStudentArchived: (studentId: string, archived: boolean) => Promise<boolean>;
  onAddProgressLog: (
    studentId: string,
    payload: { date?: string; weight?: string; note: string }
  ) => Promise<boolean>;
  onDeleteProgressLog: (studentId: string, entryId: string) => Promise<boolean>;
  onDeleteStudent: (studentId: string) => Promise<boolean>;
  onGenerateMonth: (year: number, month: number) => Promise<number | null>;
  onToggleLock: (sessionId: string, locked: boolean) => Promise<boolean>;
  onToggleRequireCode: (sessionId: string, requireAccessCode: boolean) => Promise<boolean>;
  onRegenerateCode: (sessionId: string) => Promise<string | null>;
  onSaveSessionNotes: (
    sessionId: string,
    payload: {
      topic: string;
      notes: string;
      resourceUrl: string | null;
      recordingUrl: string | null;
    }
  ) => Promise<boolean>;
  onSetSessionArchived: (sessionId: string, archived: boolean) => Promise<boolean>;
  onArchiveOlderSessions: (months: number) => Promise<number | null>;
  onDeleteSession: (sessionId: string) => Promise<boolean>;
  onUpdateProgram: (payload: { programName: string; cohort: string }) => Promise<boolean>;
  onResetDemo: () => Promise<boolean>;
  onCreateAnnouncement: (payload: {
    title: string;
    body: string;
    pinned: boolean;
  }) => Promise<boolean>;
  onUpdateAnnouncement: (
    id: string,
    payload: { title?: string; body?: string; pinned?: boolean }
  ) => Promise<boolean>;
  onDeleteAnnouncement: (id: string) => Promise<boolean>;
  onOpenNewSession: () => void;
}

const ADMIN_TABS: { id: AdminTab; label: string }[] = [
  { id: 'overview', label: 'Codes & Settings' },
  { id: 'notices', label: 'Notices' },
  { id: 'meet', label: 'Google Meet' },
  { id: 'rollcall', label: 'Mark Attendance' },
  { id: 'absentees', label: 'Absentees' },
  { id: 'weeks', label: 'Weeks' },
  { id: 'students', label: 'Students' },
  { id: 'archive', label: 'Archive' },
];

function currentMonthInputValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function AdminPortalView({
  state,
  announcements,
  activeSession,
  viewers,
  connection,
  adminConfigured,
  isAdmin,
  adminLoaded,
  adminCodes,
  memberDetails,
  verifiedCodes,
  onSelectSession,
  onVerifyCode,
  onClearVerifiedCode,
  onOpenPublicAttendance,
  onSaveMeet,
  onSetupAdmin,
  onLoginAdmin,
  onLogoutAdmin,
  onChangePasscode,
  onMark,
  onBulkMark,
  onAddStudent,
  onUpdateStudent,
  onSetStudentArchived,
  onAddProgressLog,
  onDeleteProgressLog,
  onDeleteStudent,
  onGenerateMonth,
  onToggleLock,
  onToggleRequireCode,
  onRegenerateCode,
  onSaveSessionNotes,
  onSetSessionArchived,
  onArchiveOlderSessions,
  onDeleteSession,
  onUpdateProgram,
  onResetDemo,
  onCreateAnnouncement,
  onUpdateAnnouncement,
  onDeleteAnnouncement,
  onOpenNewSession,
}: AdminPortalViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);
  const [undoBanner, setUndoBanner] = useState<{
    kind: 'student' | 'session';
    id: string;
    label: string;
  } | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  // Auth form states
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Check-in code copy & Friday month generator states
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [monthInput, setMonthInput] = useState(currentMonthInputValue);
  const [genMessage, setGenMessage] = useState<string | null>(null);
  const [generatingMonth, setGeneratingMonth] = useState(false);

  // Member management states (includes Admin-only private weight, age, dateOfBirth)
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Group A');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newWeight, setNewWeight] = useState('');
  const [newAge, setNewAge] = useState('');
  const [newDob, setNewDob] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    name: '',
    role: '',
    phone: '',
    email: '',
    weight: '',
    age: '',
    dateOfBirth: '',
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Program & passcode change states
  const [programName, setProgramName] = useState(state.programName);
  const [cohort, setCohort] = useState(state.cohort);
  const [programSaved, setProgramSaved] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!adminLoaded) {
    return (
      <div className="max-w-md mx-auto py-16">
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  // First-time Admin Setup
  if (!adminConfigured) {
    const handleSetup = async (e: FormEvent) => {
      e.preventDefault();
      setAuthError(null);
      if (passcode.trim().length < 6) {
        setAuthError('Passcode must be at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcodes do not match.');
        return;
      }
      setAuthBusy(true);
      const res = await onSetupAdmin(passcode.trim());
      setAuthBusy(false);
      if (!res.ok) setAuthError(res.error || 'Could not create admin passcode.');
      else {
        setPasscode('');
        setConfirmPasscode('');
      }
    };

    return (
      <div className="max-w-md mx-auto py-10">
        <form
          onSubmit={handleSetup}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-2">
            <img
              src={COMPANY_LOGO_URL}
              alt={COMPANY_NAME}
              className="h-14 w-auto object-contain mix-blend-multiply mb-1"
            />
            <div className="inline-flex items-center gap-2 text-teal-700 font-medium text-sm">
              <ShieldCheck className="w-4 h-4" />
              <span>Admin Portal setup</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Create your admin passcode
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              This protects your training codes, attendance controls, weeks, absentees, and private student records (weight, age, and date of birth).
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="setup-passcode" className="block text-xs font-medium text-slate-600 mb-1">
                New admin passcode (min. 6 characters)
              </label>
              <input
                id="setup-passcode"
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter a secure passcode"
                className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-600 mb-1">
                Confirm passcode
              </label>
              <input
                id="setup-confirm"
                type="password"
                required
                minLength={6}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Re-enter your passcode"
                className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
              />
            </div>
          </div>

          {authError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full h-11 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {authBusy ? 'Creating...' : 'Create passcode & open Admin Portal'}
          </button>
        </form>
      </div>
    );
  }

  // Admin Sign-In Gate
  if (!isAdmin) {
    const handleLogin = async (e: FormEvent) => {
      e.preventDefault();
      setAuthError(null);
      setAuthBusy(true);
      const res = await onLoginAdmin(passcode.trim());
      setAuthBusy(false);
      if (!res.ok) setAuthError(res.error || 'Incorrect admin passcode.');
      else setPasscode('');
    };

    return (
      <div className="max-w-md mx-auto py-10">
        <form
          onSubmit={handleLogin}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-2">
            <img
              src={COMPANY_LOGO_URL}
              alt={COMPANY_NAME}
              className="h-14 w-auto object-contain mix-blend-multiply mb-1"
            />
            <div className="inline-flex items-center gap-2 text-teal-700 font-medium text-sm">
              <KeyRound className="w-4 h-4" />
              <span>Admin access required</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Sign in to Admin Portal
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Manage training codes, mark attendance, lock closed days, view absentees, weeks, and student details.
            </p>
          </div>

          <div>
            <label htmlFor="admin-login-pin" className="block text-xs font-medium text-slate-600 mb-1">
              Admin passcode
            </label>
            <input
              id="admin-login-pin"
              type="password"
              required
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter admin passcode"
              className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700"
            />
            {authError && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                {authError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={authBusy || !passcode.trim()}
            className="w-full h-11 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {authBusy ? 'Signing in...' : 'Unlock Admin Portal'}
          </button>
        </form>
      </div>
    );
  }

  // Authenticated Admin Portal helpers
  const handleCopyCode = async (sessionId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(sessionId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleGenerateFridays = async () => {
    const [y, m] = monthInput.split('-').map(Number);
    if (!y || !m || generatingMonth) return;
    setGeneratingMonth(true);
    setGenMessage(null);
    const added = await onGenerateMonth(y, m);
    setGeneratingMonth(false);
    if (added === null) return;
    const label = new Date(y, m - 1, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
    setGenMessage(
      added > 0
        ? `Added ${added} Friday ${added === 1 ? 'week' : 'weeks'} for ${label}.`
        : `All Fridays for ${label} are already scheduled.`
    );
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || addingMember) return;
    setAddingMember(true);
    const ok = await onAddStudent({
      name: newName.trim(),
      role: newRole.trim() || 'General',
      phone: newPhone.trim(),
      email: newEmail.trim(),
      weight: newWeight.trim(),
      age: newAge.trim(),
      dateOfBirth: newDob,
    });
    setAddingMember(false);
    if (ok) {
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      setNewWeight('');
      setNewAge('');
      setNewDob('');
    }
  };

  const startEdit = (student: Student) => {
    const priv = memberDetails[student.id] ?? { weight: '', age: '', dateOfBirth: '' };
    setEditingId(student.id);
    setEditDraft({
      name: student.name,
      role: student.role,
      phone: student.phone ?? '',
      email: student.email,
      weight: priv.weight,
      age: priv.age,
      dateOfBirth: priv.dateOfBirth,
    });
  };

  const saveEdit = async (studentId: string) => {
    if (!editDraft.name.trim()) return;
    const ok = await onUpdateStudent(studentId, {
      name: editDraft.name.trim(),
      role: editDraft.role.trim() || 'General',
      phone: editDraft.phone.trim(),
      email: editDraft.email.trim(),
      weight: editDraft.weight.trim(),
      age: editDraft.age.trim(),
      dateOfBirth: editDraft.dateOfBirth,
    });
    if (ok) setEditingId(null);
  };

  const handleSaveProgram = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onUpdateProgram({ programName: programName.trim(), cohort: cohort.trim() });
    if (ok) {
      setProgramSaved(true);
      setTimeout(() => setProgramSaved(false), 2000);
    }
  };

  const handleChangePin = async (e: FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    const res = await onChangePasscode(currentPin.trim(), nextPin.trim());
    if (!res.ok) {
      setPinMsg({ ok: false, text: res.error || 'Could not update passcode.' });
    } else {
      setPinMsg({ ok: true, text: 'Admin passcode updated.' });
      setCurrentPin('');
      setNextPin('');
    }
  };

  const activeStudents = getActiveStudents(state.students);
  const archivedStudents = getArchivedStudents(state.students);
  const activeSessions = getActiveSessions(state.sessions);
  const archivedSessions = getArchivedSessions(state.sessions);
  const archiveCount = archivedStudents.length + archivedSessions.length;
  const profileStudent = state.students.find((s) => s.id === profileStudentId) ?? null;

  const handleArchiveStudent = async (student: Student) => {
    const ok = await onSetStudentArchived(student.id, true);
    if (ok) {
      setUndoBanner({ kind: 'student', id: student.id, label: `${student.name} moved to Archive.` });
    }
    return ok;
  };

  const handleArchiveSession = async (session: TrainingSession) => {
    const ok = await onSetSessionArchived(session.id, true);
    if (ok) {
      setUndoBanner({ kind: 'session', id: session.id, label: `${session.title} moved to Archive.` });
    }
    return ok;
  };

  const handleUndoArchive = async () => {
    if (!undoBanner) return;
    const item = undoBanner;
    setUndoBanner(null);
    if (item.kind === 'student') {
      await onSetStudentArchived(item.id, false);
    } else {
      await onSetSessionArchived(item.id, false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin Header & Internal Tab Bar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-teal-700 mb-1">Admin Portal</div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Manage attendance & members
            </h1>
          </div>

          <button
            type="button"
            onClick={onLogoutAdmin}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>

        <nav
          className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 no-print"
          aria-label="Admin sections"
        >
          {ADMIN_TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active ? 'text-teal-800' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span>{t.label}</span>
                {t.id === 'notices' && announcements.length > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-teal-100 text-teal-800 rounded tabular-nums">
                    {announcements.length}
                  </span>
                )}
                {t.id === 'archive' && archiveCount > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-100 text-amber-800 rounded tabular-nums">
                    {archiveCount}
                  </span>
                )}
                {active && (
                  <span
                    className="absolute left-2 right-2 bottom-0 h-[2px] bg-teal-700"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {undoBanner && (
        <div
          role="status"
          className="px-4 py-3 bg-slate-900 text-white rounded-xl flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          <span className="inline-flex items-center gap-2">
            <Archive className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{undoBanner.label}</span>
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleUndoArchive}
              className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => {
                setUndoBanner(null);
                setTab('archive');
              }}
              className="text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              View Archive
            </button>
            <button
              type="button"
              onClick={() => setUndoBanner(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Tab 1: Codes & Settings */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Weekly Friday codes & locks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Copy a week&apos;s code to share with members or the group. Lock a week once the day ends so nobody can mark attendance anymore.
                </p>
                {genMessage && (
                  <p className="text-xs font-medium text-teal-700 mt-1">{genMessage}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  type="month"
                  value={monthInput}
                  onChange={(e) => setMonthInput(e.target.value)}
                  aria-label="Select month to generate Fridays"
                  className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={generatingMonth}
                  onClick={handleGenerateFridays}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>{generatingMonth ? 'Adding...' : 'Add month Fridays'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenNewSession}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add week</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {activeSessions.map((session) => {
                const code = adminCodes[session.id] ?? '------';
                return (
                  <div
                    key={session.id}
                    className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{session.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {formatDateWithDay(session.date)} · {session.startTime}–{session.endTime} ·{' '}
                        {session.location}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <span className="font-mono text-sm sm:text-base font-semibold tracking-wider text-slate-900 tabular-nums select-all">
                          {code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(session.id, code)}
                          aria-label={`Copy code for ${session.title}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {copiedId === session.id ? (
                            <Check className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRegenerateCode(session.id)}
                          aria-label={`Generate new code for ${session.title}`}
                          title="Generate new code"
                          className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleLock(session.id, !session.locked)}
                        className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                          session.locked
                            ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {session.locked ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Unlock day</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>Lock day</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          setTab('meet');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{session.meetUrl ? 'Google Meet ready' : 'Add Google Meet'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          setTab('rollcall');
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                      >
                        Mark attendance
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleSaveProgram}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Program details
              </h2>
              <div>
                <label htmlFor="admin-prog-name" className="block text-xs font-medium text-slate-600 mb-1">
                  Program name
                </label>
                <input
                  id="admin-prog-name"
                  type="text"
                  maxLength={80}
                  value={programName}
                  onChange={(e) => setProgramName(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label htmlFor="admin-prog-cohort" className="block text-xs font-medium text-slate-600 mb-1">
                  Cohort label
                </label>
                <input
                  id="admin-prog-cohort"
                  type="text"
                  maxLength={40}
                  value={cohort}
                  onChange={(e) => setCohort(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {programSaved ? 'Saved' : 'Save program'}
                </button>

                {confirmReset ? (
                  <div className="inline-flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        await onResetDemo();
                        setConfirmReset(false);
                      }}
                      className="font-medium text-red-700 hover:text-red-900 cursor-pointer"
                    >
                      Confirm reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-slate-500 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset sample data</span>
                  </button>
                )}
              </div>
            </form>

            <form
              onSubmit={handleChangePin}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Change admin passcode
              </h2>
              <div>
                <label htmlFor="admin-cur-pin" className="block text-xs font-medium text-slate-600 mb-1">
                  Current passcode
                </label>
                <input
                  id="admin-cur-pin"
                  type="password"
                  required
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label htmlFor="admin-new-pin" className="block text-xs font-medium text-slate-600 mb-1">
                  New passcode (min. 6 characters)
                </label>
                <input
                  id="admin-new-pin"
                  type="password"
                  required
                  minLength={6}
                  value={nextPin}
                  onChange={(e) => setNextPin(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              {pinMsg && (
                <p className={`text-xs font-medium ${pinMsg.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {pinMsg.text}
                </p>
              )}
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Update passcode
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tab: Notice Board / Announcements */}
      {tab === 'notices' && (
        <AdminNoticesView
          announcements={announcements}
          onCreate={onCreateAnnouncement}
          onUpdate={onUpdateAnnouncement}
          onDelete={onDeleteAnnouncement}
        />
      )}

      {/* Tab 2: Google Meet link manager */}
      {tab === 'meet' && activeSession && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Google Meet links
              </h2>
              <p className="text-xs text-slate-500">
                Paste a Google Meet link or meeting code for any week below. It immediately appears on the public Google Meet page for everyone to join.
              </p>
            </div>
            {activeSessions.length > 1 && (
              <select
                aria-label="Choose training week for Google Meet"
                value={activeSession.id}
                onChange={(e) => onSelectSession(e.target.value)}
                className="h-10 px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 max-w-[260px]"
              >
                {activeSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.meetUrl ? 'Link saved' : 'No link'})
                  </option>
                ))}
              </select>
            )}
          </div>

          <GoogleMeetCard
            session={activeSession}
            isAdmin={true}
            onSaveMeet={onSaveMeet}
          />

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                All weeks overview
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {activeSessions.map((s) => {
                const isSelected = s.id === activeSession.id;
                return (
                  <div
                    key={s.id}
                    className={`px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isSelected ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900">{s.title}</div>
                      <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {formatDateWithDay(s.date)} · {s.startTime}–{s.endTime}
                      </div>
                      {s.meetUrl && (
                        <div className="font-mono text-xs text-teal-800 truncate max-w-md mt-0.5">
                          {s.meetUrl}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {s.meetUrl && (
                        <a
                          href={s.meetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Meet</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {isSelected ? 'Editing above' : s.meetUrl ? 'Edit link' : 'Paste link'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Tab 3: Admin Mark Attendance (full roll call controls) */}
      {tab === 'rollcall' && activeSession && (
        <LiveRollCallView
          state={state}
          activeSession={activeSession}
          viewers={viewers}
          connection={connection}
          isAdmin={true}
          adminCode={adminCodes[activeSession.id]}
          verifiedCode={verifiedCodes[activeSession.id]}
          onVerifyCode={onVerifyCode}
          onClearVerifiedCode={onClearVerifiedCode}
          onSelectSession={onSelectSession}
          onOpenNewSession={onOpenNewSession}
          onOpenSelfCheckIn={onOpenPublicAttendance}
          onOpenAdmin={() => setTab('overview')}
          onMark={onMark}
          onBulkMark={onBulkMark}
          onToggleLock={onToggleLock}
          onToggleRequireCode={onToggleRequireCode}
          onRegenerateCode={onRegenerateCode}
          onOpenProfile={(id) => setProfileStudentId(id)}
        />
      )}

      {/* Tab 3: Absentees */}
      {tab === 'absentees' && (
        <AbsenteesView
          state={state}
          isAdmin={true}
          verifiedCodes={verifiedCodes}
          onMark={onMark}
          onJumpToSession={(sessionId) => {
            onSelectSession(sessionId);
            setTab('rollcall');
          }}
          onOpenProfile={(id) => setProfileStudentId(id)}
        />
      )}

      {/* Tab 4: Weeks */}
      {tab === 'weeks' && activeSession && (
        <SessionsView
          state={state}
          activeSessionId={activeSession.id}
          isAdmin={true}
          onOpenAdmin={() => setTab('overview')}
          onOpenSession={(sessionId) => {
            onSelectSession(sessionId);
            setTab('rollcall');
          }}
          onOpenNewSession={onOpenNewSession}
          onGenerateMonth={onGenerateMonth}
          onToggleLock={onToggleLock}
          onSaveNotes={onSaveSessionNotes}
          onArchiveSession={async (sessionId) => {
            const target = state.sessions.find((s) => s.id === sessionId);
            if (!target) return false;
            return handleArchiveSession(target);
          }}
          onArchiveOlder={onArchiveOlderSessions}
          onDeleteSession={onDeleteSession}
        />
      )}

      {/* Tab 5: Students + Admin-only private fields (weight, age, dateOfBirth) */}
      {tab === 'students' && (() => {
        const overallSeason = calculateOverallStats(state);
        const studentSeasonStats = activeStudents.map((s) => ({
          id: s.id,
          stats: calculateStudentStats(s.id, activeSessions),
        }));
        const perfectCount = studentSeasonStats.filter(
          (x) => x.stats.sessionsTotal > 0 && x.stats.present === x.stats.sessionsTotal
        ).length;
        const steadyCount = studentSeasonStats.filter(
          (x) => x.stats.sessionsTotal > 0 && x.stats.attendancePercent >= 75
        ).length;
        const statsById = new Map(studentSeasonStats.map((x) => [x.id, x.stats]));

        return (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Members & private details ({activeStudents.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tap a name for attendance history & progress log · Swipe left to archive · Swipe right to delete.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 bg-slate-50/50 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Active weeks</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {activeSessions.length}
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Season average</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatPercent(overallSeason.averageSessionPercent)}
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Attended all weeks</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
                {perfectCount} / {activeStudents.length}
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">75%+ attendance</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-teal-800 tabular-nums">
                {steadyCount} / {activeStudents.length}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleAddMember}
            className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3">
                <label htmlFor="admin-add-name" className="block text-xs font-medium text-slate-600 mb-1">
                  Full name
                </label>
                <input
                  id="admin-add-name"
                  type="text"
                  required
                  maxLength={80}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Tunde Bakare"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="admin-add-group" className="block text-xs font-medium text-slate-600 mb-1">
                  Group
                </label>
                <input
                  id="admin-add-group"
                  type="text"
                  maxLength={40}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Group A"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="admin-add-phone" className="block text-xs font-medium text-slate-600 mb-1">
                  Phone number
                </label>
                <input
                  id="admin-add-phone"
                  type="tel"
                  maxLength={40}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+1 555-0100"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="admin-add-email" className="block text-xs font-medium text-slate-600 mb-1">
                  Email (optional)
                </label>
                <input
                  id="admin-add-email"
                  type="email"
                  maxLength={120}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label htmlFor="admin-add-weight" className="block text-xs font-medium text-slate-600 mb-1">
                  Weight (Admin only)
                </label>
                <input
                  id="admin-add-weight"
                  type="text"
                  maxLength={24}
                  value={newWeight}
                  onChange={(e) => setNewWeight(e.target.value)}
                  placeholder="e.g., 68 kg"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="admin-add-dob" className="block text-xs font-medium text-slate-600 mb-1">
                  Date of birth (Admin only)
                </label>
                <input
                  id="admin-add-dob"
                  type="date"
                  value={newDob}
                  onChange={(e) => {
                    const dobVal = e.target.value;
                    setNewDob(dobVal);
                    const calculated = computeAgeFromDob(dobVal);
                    if (calculated) setNewAge(calculated);
                  }}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="admin-add-age" className="block text-xs font-medium text-slate-600 mb-1">
                  Age (Admin only)
                </label>
                <input
                  id="admin-add-age"
                  type="number"
                  min={0}
                  max={130}
                  value={newAge}
                  onChange={(e) => setNewAge(e.target.value)}
                  placeholder="25"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div className="md:col-span-4 flex justify-end">
                <button
                  type="submit"
                  disabled={addingMember || !newName.trim()}
                  className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 h-10 px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add member</span>
                </button>
              </div>
            </div>
          </form>

          {/* Mobile swipeable member list (Swipe left -> Archive, Swipe right -> Delete) */}
          <div className="md:hidden divide-y divide-slate-100">
            {activeStudents.length === 0 ? (
              <p className="py-10 px-5 text-center text-sm text-slate-500">
                No active members. Add one above or restore from Archive.
              </p>
            ) : (
              activeStudents.map((student, idx) => {
                const priv = memberDetails[student.id] ?? { weight: '', age: '', dateOfBirth: '' };
                const st = statsById.get(student.id) ?? {
                  sessionsTotal: activeSessions.length,
                  present: 0,
                  absent: 0,
                  unmarked: activeSessions.length,
                  attendancePercent: 0,
                };
                const seasonColor =
                  st.present === 0 && st.absent === 0
                    ? 'text-slate-400'
                    : st.attendancePercent >= 75
                    ? 'text-emerald-700'
                    : st.attendancePercent >= 50
                    ? 'text-amber-700'
                    : 'text-red-700';
                return (
                  <SwipeableRow
                    key={student.id}
                    disabled={confirmDeleteId === student.id}
                    onSwipeLeft={() => {
                      void handleArchiveStudent(student);
                    }}
                    onSwipeRight={() => setConfirmDeleteId(student.id)}
                  >
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setProfileStudentId(student.id)}
                              className="font-semibold text-slate-900 hover:text-teal-700 text-left truncate cursor-pointer"
                            >
                              {student.name}
                            </button>
                          </div>
                          <div className="mt-0.5 pl-6 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{student.role}</span>
                            <span className={`font-mono font-semibold tabular-nums ${seasonColor}`}>
                              {formatPercent(st.attendancePercent)} ({st.present}/{st.sessionsTotal})
                            </span>
                            {priv.weight && <span className="font-mono text-slate-600">{priv.weight}</span>}
                            {priv.age && <span className="font-mono text-slate-600">{priv.age} yrs</span>}
                          </div>
                        </div>

                        {confirmDeleteId === student.id ? (
                          <div className="inline-flex items-center gap-2 text-xs shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteStudent(student.id);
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
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleArchiveStudent(student)}
                              aria-label={`Archive ${student.name}`}
                              className="p-1.5 text-slate-400 hover:text-amber-700 cursor-pointer"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(student.id)}
                              aria-label={`Delete ${student.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </SwipeableRow>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-2 w-10">#</th>
                  <th className="py-3 px-3">Name & group</th>
                  <th className="py-3 px-3 whitespace-nowrap">Season %</th>
                  <th className="py-3 px-3">Phone</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-3 bg-slate-50/70">Weight</th>
                  <th className="py-3 px-3 bg-slate-50/70">Age</th>
                  <th className="py-3 px-3 bg-slate-50/70">Date of birth</th>
                  <th className="py-3 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {activeStudents.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 px-6 text-center text-slate-500">
                      No active members on the roster yet. Add your first member above or restore from Archive.
                    </td>
                  </tr>
                ) : (
                  activeStudents.map((student, idx) => {
                    const isEditing = editingId === student.id;
                    const priv = memberDetails[student.id] ?? { weight: '', age: '', dateOfBirth: '' };
                    const st = statsById.get(student.id) ?? {
                      sessionsTotal: activeSessions.length,
                      present: 0,
                      absent: 0,
                      unmarked: activeSessions.length,
                      attendancePercent: 0,
                    };
                    const seasonColor =
                      st.present === 0 && st.absent === 0
                        ? 'text-slate-400'
                        : st.attendancePercent >= 75
                        ? 'text-emerald-700'
                        : st.attendancePercent >= 50
                        ? 'text-amber-700'
                        : 'text-red-700';
                    return (
                      <tr key={student.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pl-6 pr-2 font-mono text-xs text-slate-400 tabular-nums align-top pt-3.5">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-3 align-top">
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                value={editDraft.name}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({ ...prev, name: e.target.value }))
                                }
                                aria-label="Edit name"
                                className="h-8 px-2 text-sm border border-teal-700 rounded-md w-full max-w-[190px]"
                              />
                              <input
                                type="text"
                                value={editDraft.role}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({ ...prev, role: e.target.value }))
                                }
                                aria-label="Edit group"
                                className="h-7 px-2 text-xs border border-slate-300 rounded-md w-28 block"
                              />
                            </div>
                          ) : (
                            <div>
                              <button
                                type="button"
                                onClick={() => setProfileStudentId(student.id)}
                                className="font-semibold text-slate-900 hover:text-teal-700 hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {student.name}
                              </button>
                              <div className="text-xs text-slate-500">{student.role}</div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap align-top pt-3.5">
                          <div className={`font-mono text-xs font-semibold tabular-nums ${seasonColor}`}>
                            {formatPercent(st.attendancePercent)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {st.present}/{st.sessionsTotal} wks
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap align-top pt-3.5">
                          {isEditing ? (
                            <input
                              type="tel"
                              value={editDraft.phone}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, phone: e.target.value }))
                              }
                              aria-label="Edit phone"
                              className="h-8 px-2 text-xs font-mono border border-slate-300 rounded-md w-36"
                            />
                          ) : student.phone ? (
                            <a
                              href={formatTelHref(student.phone)}
                              className="inline-flex items-center gap-1 font-mono text-teal-700 hover:text-teal-900 tabular-nums"
                            >
                              <Phone className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{student.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500 align-top pt-3.5">
                          {isEditing ? (
                            <input
                              type="email"
                              value={editDraft.email}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, email: e.target.value }))
                              }
                              aria-label="Edit email"
                              className="h-8 px-2 text-xs border border-slate-300 rounded-md w-44"
                            />
                          ) : (
                            student.email || '—'
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums bg-slate-50/40 align-top pt-3.5">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editDraft.weight}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, weight: e.target.value }))
                              }
                              placeholder="68 kg"
                              aria-label="Edit weight"
                              className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-md w-20"
                            />
                          ) : (
                            <span className={priv.weight ? 'text-slate-800' : 'text-slate-400'}>
                              {priv.weight || '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums bg-slate-50/40 align-top pt-3.5">
                          {isEditing ? (
                            <input
                              type="number"
                              min={0}
                              max={130}
                              value={editDraft.age}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, age: e.target.value }))
                              }
                              aria-label="Edit age"
                              className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-md w-16"
                            />
                          ) : (
                            <span className={priv.age ? 'text-slate-800' : 'text-slate-400'}>
                              {priv.age ? `${priv.age} yrs` : '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums bg-slate-50/40 whitespace-nowrap align-top pt-3.5">
                          {isEditing ? (
                            <input
                              type="date"
                              value={editDraft.dateOfBirth}
                              onChange={(e) => {
                                const nextDob = e.target.value;
                                const calcAge = computeAgeFromDob(nextDob);
                                setEditDraft((prev) => ({
                                  ...prev,
                                  dateOfBirth: nextDob,
                                  age: calcAge || prev.age,
                                }));
                              }}
                              aria-label="Edit date of birth"
                              className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-md w-36"
                            />
                          ) : (
                            <span className={priv.dateOfBirth ? 'text-slate-800' : 'text-slate-400'}>
                              {priv.dateOfBirth ? formatShortDate(priv.dateOfBirth) : '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap align-top pt-3.5">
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
                                Confirm remove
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
                                title="Edit member"
                                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleArchiveStudent(student)}
                                aria-label={`Archive ${student.name}`}
                                title="Archive member"
                                className="text-slate-400 hover:text-amber-700 cursor-pointer"
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(student.id)}
                                aria-label={`Remove ${student.name}`}
                                title="Delete member"
                                className="text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
        );
      })()}

      {/* Tab 6: Archive (old classes & inactive members kept safely out of main progress) */}
      {tab === 'archive' && (
        <div className="space-y-6">
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-5 py-3.5 text-sm text-amber-900">
            Archived members and classes are saved here for future reference and{' '}
            <strong>do not affect</strong> active attendance percentages, roll call, or exports.
            Swipe left to restore or right to delete.
          </div>

          {/* Archived Members */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Archived members ({archivedStudents.length})
              </h2>
            </div>

            {archivedStudents.length === 0 ? (
              <p className="py-8 px-6 text-sm text-slate-500">
                No archived members yet. Swipe left on a member in the Students tab to move them here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {archivedStudents.map((student) => {
                  const st = calculateStudentStats(student.id, activeSessions);
                  return (
                    <SwipeableRow
                      key={student.id}
                      disabled={confirmDeleteId === student.id}
                      swipeLeftLabel="Restore"
                      swipeLeftIcon="restore"
                      onSwipeLeft={() => {
                        void onSetStudentArchived(student.id, false);
                      }}
                      onSwipeRight={() => setConfirmDeleteId(student.id)}
                    >
                      <div className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setProfileStudentId(student.id)}
                            className="font-semibold text-slate-900 hover:text-teal-700 hover:underline underline-offset-2 text-left cursor-pointer"
                          >
                            {student.name}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {student.role} · {formatPercent(st.attendancePercent)} across active weeks
                            {student.archivedAt
                              ? ` · Archived ${formatShortDate(student.archivedAt.slice(0, 10))}`
                              : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSetStudentArchived(student.id, false)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                          {confirmDeleteId === student.id ? (
                            <span className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteStudent(student.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="font-semibold text-red-700 cursor-pointer"
                              >
                                Confirm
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
                              onClick={() => setConfirmDeleteId(student.id)}
                              aria-label={`Delete ${student.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </SwipeableRow>
                  );
                })}
              </div>
            )}
          </section>

          {/* Archived Classes */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Archived classes ({archivedSessions.length})
              </h2>
            </div>

            {archivedSessions.length === 0 ? (
              <p className="py-8 px-6 text-sm text-slate-500">
                No archived classes yet. Classes older than 5 months can be archived in one tap from the Weeks tab.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {archivedSessions.map((ses) => {
                  const st = calculateSessionStats(
                    ses,
                    activeStudents.map((s) => s.id)
                  );
                  const safeResource = normalizeSafeUrl(ses.resourceUrl);
                  const safeRecording = normalizeSafeUrl(ses.recordingUrl);
                  return (
                    <SwipeableRow
                      key={ses.id}
                      disabled={confirmDeleteSessionId === ses.id}
                      swipeLeftLabel="Restore"
                      swipeLeftIcon="restore"
                      onSwipeLeft={() => {
                        void onSetSessionArchived(ses.id, false);
                      }}
                      onSwipeRight={
                        state.sessions.length > 1
                          ? () => setConfirmDeleteSessionId(ses.id)
                          : undefined
                      }
                    >
                      <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold text-slate-900">{ses.title}</div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {formatDateWithDay(ses.date)} · {formatPercent(st.attendancePercent)} (
                            {st.present}/{st.total} present)
                          </div>
                          {ses.topic && (
                            <div className="text-xs text-slate-700 font-medium">
                              Topic: {ses.topic}
                            </div>
                          )}
                          {(safeResource || safeRecording) && (
                            <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                              {safeResource && (
                                <a
                                  href={safeResource}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>Slides</span>
                                </a>
                              )}
                              {safeRecording && (
                                <a
                                  href={safeRecording}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900"
                                >
                                  <PlayCircle className="w-3 h-3" />
                                  <span>Replay</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSetSessionArchived(ses.id, false)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                          {state.sessions.length > 1 &&
                            (confirmDeleteSessionId === ses.id ? (
                              <span className="inline-flex items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteSession(ses.id);
                                    setConfirmDeleteSessionId(null);
                                  }}
                                  className="font-semibold text-red-700 cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSessionId(null)}
                                  className="text-slate-500 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSessionId(ses.id)}
                                aria-label={`Delete ${ses.title}`}
                                className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                        </div>
                      </div>
                    </SwipeableRow>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      <MemberProfileDrawer
        student={profileStudent}
        sessions={state.sessions}
        isAdmin={true}
        privateDetails={profileStudent ? memberDetails[profileStudent.id] : undefined}
        onClose={() => setProfileStudentId(null)}
        onAddProgressLog={onAddProgressLog}
        onDeleteProgressLog={onDeleteProgressLog}
        onToggleArchive={async (studentId, archived) => {
          const target = state.students.find((s) => s.id === studentId);
          if (archived && target) return handleArchiveStudent(target);
          return onSetStudentArchived(studentId, archived);
        }}
        onDeleteStudent={onDeleteStudent}
      />
    </div>
  );
}
