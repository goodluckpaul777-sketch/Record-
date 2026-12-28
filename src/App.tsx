import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { NavView } from './types/attendance';
import { useAttendance } from './hooks/useAttendance';
import { TopBar } from './components/TopBar';
import { PublicAttendanceView } from './components/PublicAttendanceView';
import { AdminPortalView } from './components/AdminPortalView';
import { ShareModal } from './components/ShareModal';
import { SessionFormModal } from './components/SessionFormModal';
import { SelfCheckInView } from './components/SelfCheckInView';
import { LiveVideoView } from './components/LiveVideoView';
import { UserAuthGate } from './components/UserAuthGate';
import { COMPANY_NAME } from './lib/brand';
import { getActiveSessions, getActiveStudents } from './utils/calculations';

function readInitialQueryParams(): {
  sessionId: string | null;
  selfCheckIn: boolean;
  videoMode: boolean;
} {
  if (typeof window === 'undefined') {
    return { sessionId: null, selfCheckIn: false, videoMode: false };
  }
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  return {
    sessionId: params.get('session'),
    selfCheckIn: mode === 'checkin',
    videoMode: mode === 'video',
  };
}

export default function App() {
  const initialParams = useMemo(() => readInitialQueryParams(), []);
  const {
    state,
    announcements,
    viewers,
    connection,
    error,
    retryLoad,
    clearError,
    user,
    hasUsers,
    authLoaded,
    registerUser,
    loginUser,
    logoutUser,
    adminConfigured,
    isAdmin,
    adminLoaded,
    adminCodes,
    memberDetails,
    verifiedCodes,
    clearVerifiedCode,
    setupAdmin,
    loginAdmin,
    logoutAdmin,
    changeAdminPasscode,
    markAttendance,
    bulkMark,
    addStudent,
    updateStudent,
    setStudentArchived,
    addProgressLog,
    deleteProgressLog,
    deleteStudent,
    createSession,
    generateMonthFridays,
    updateSession,
    setSessionArchived,
    archiveOlderSessions,
    regenerateCode,
    verifyCheckInCode,
    selfCheckInRegister,
    deleteSession,
    updateProgram,
    resetDemo,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
  } = useAttendance();

  const [activeView, setActiveView] = useState<NavView>(
    initialParams.videoMode ? 'video' : 'attendance'
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialParams.sessionId);
  const [selfCheckInMode, setSelfCheckInMode] = useState<boolean>(initialParams.selfCheckIn);
  const [shareOpen, setShareOpen] = useState(false);
  const [newSessionOpen, setNewSessionOpen] = useState(false);

  const activeSession = useMemo(() => {
    if (!state || state.sessions.length === 0) return null;
    const activeList = getActiveSessions(state.sessions);
    const pool = activeList.length > 0 ? activeList : state.sessions;
    if (selectedSessionId) {
      const found = pool.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    const latestOpen = [...pool].reverse().find((s) => !s.locked);
    return latestOpen ?? pool[pool.length - 1];
  }, [selectedSessionId, state]);

  useEffect(() => {
    if (!activeSession || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('session', activeSession.id);
    if (selfCheckInMode) {
      url.searchParams.set('mode', 'checkin');
    } else if (activeView === 'video') {
      url.searchParams.set('mode', 'video');
    } else {
      url.searchParams.delete('mode');
    }
    window.history.replaceState({}, '', url.toString());
  }, [activeSession, activeView, selfCheckInMode]);

  const handleSignOut = async () => {
    await logoutUser();
    setSelfCheckInMode(false);
    setActiveView('attendance');
  };

  if (!user) {
    return (
      <UserAuthGate
        hasUsers={hasUsers}
        authLoaded={authLoaded}
        onRegister={async (name, password) => {
          const res = await registerUser(name, password);
          if (res.ok) retryLoad();
          return res;
        }}
        onLogin={async (name, password) => {
          const res = await loginUser(name, password);
          if (res.ok) retryLoad();
          return res;
        }}
      />
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <TopBar
          activeView={activeView}
          onNavigate={setActiveView}
          isAdmin={isAdmin}
          onOpenShare={() => setShareOpen(true)}
          userName={user.name}
          onSignOut={handleSignOut}
        />
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="space-y-4">
            <div className="h-8 w-56 bg-slate-200 rounded-lg animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
            <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  if (selfCheckInMode && activeSession) {
    return (
      <>
        {error && (
          <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-red-700 text-white px-4 py-3 rounded-lg flex items-center gap-3 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
            <button type="button" onClick={clearError} aria-label="Dismiss error" className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <SelfCheckInView
          state={state}
          session={activeSession}
          verifiedCode={verifiedCodes[activeSession.id]}
          onVerifyCode={verifyCheckInCode}
          onClearVerifiedCode={clearVerifiedCode}
          onRegister={selfCheckInRegister}
          onExit={() => setSelfCheckInMode(false)}
        />
      </>
    );
  }

  const handleOpenPublicAttendance = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setSelfCheckInMode(false);
    setActiveView('attendance');
  };

  const handleCreateSession = async (payload: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string;
  }) => {
    const created = await createSession(payload);
    if (created) {
      setSelectedSessionId(created.id);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        isAdmin={isAdmin}
        onOpenShare={() => setShareOpen(true)}
        userName={user.name}
        onSignOut={handleSignOut}
      />

      {error && (
        <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 no-print">
          <div
            role="alert"
            className="px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="text-red-700 hover:text-red-900 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 print-container ${
          activeView === 'admin' && isAdmin ? 'max-w-[1440px]' : 'max-w-[1200px]'
        }`}
      >
        {activeView === 'attendance' && activeSession && (
          <PublicAttendanceView
            state={state}
            announcements={announcements}
            activeSession={activeSession}
            connection={connection}
            viewers={viewers}
            verifiedCode={verifiedCodes[activeSession.id]}
            onSelectSession={setSelectedSessionId}
            onVerifyCode={verifyCheckInCode}
            onClearVerifiedCode={clearVerifiedCode}
            onRegister={selfCheckInRegister}
          />
        )}

        {activeView === 'video' && activeSession && (
          <LiveVideoView
            state={state}
            activeSession={activeSession}
            isAdmin={isAdmin}
            onSelectSession={setSelectedSessionId}
            onSaveMeet={(sessionId, payload) => updateSession(sessionId, payload)}
          />
        )}

        {activeView === 'admin' && (
          <AdminPortalView
            state={state}
            announcements={announcements}
            activeSession={activeSession}
            viewers={viewers}
            connection={connection}
            adminConfigured={adminConfigured}
            isAdmin={isAdmin}
            adminLoaded={adminLoaded}
            adminCodes={adminCodes}
            memberDetails={memberDetails}
            verifiedCodes={verifiedCodes}
            onSelectSession={setSelectedSessionId}
            onVerifyCode={verifyCheckInCode}
            onClearVerifiedCode={clearVerifiedCode}
            onOpenPublicAttendance={handleOpenPublicAttendance}
            onSaveMeet={(sessionId, payload) => updateSession(sessionId, payload)}
            onSetupAdmin={setupAdmin}
            onLoginAdmin={loginAdmin}
            onLogoutAdmin={logoutAdmin}
            onChangePasscode={changeAdminPasscode}
            onMark={markAttendance}
            onBulkMark={bulkMark}
            onAddStudent={addStudent}
            onUpdateStudent={updateStudent}
            onSetStudentArchived={setStudentArchived}
            onAddProgressLog={addProgressLog}
            onDeleteProgressLog={deleteProgressLog}
            onDeleteStudent={deleteStudent}
            onGenerateMonth={generateMonthFridays}
            onToggleLock={(sessionId, locked) => updateSession(sessionId, { locked })}
            onToggleRequireCode={(sessionId, requireAccessCode) =>
              updateSession(sessionId, { requireAccessCode })
            }
            onRegenerateCode={regenerateCode}
            onSaveSessionNotes={(sessionId, payload) => updateSession(sessionId, payload)}
            onSetSessionArchived={setSessionArchived}
            onArchiveOlderSessions={archiveOlderSessions}
            onDeleteSession={async (sessionId) => {
              const ok = await deleteSession(sessionId);
              if (ok && selectedSessionId === sessionId) {
                setSelectedSessionId(null);
              }
              return ok;
            }}
            onUpdateProgram={updateProgram}
            onResetDemo={resetDemo}
            onCreateAnnouncement={createAnnouncement}
            onUpdateAnnouncement={updateAnnouncement}
            onDeleteAnnouncement={deleteAnnouncement}
            onOpenNewSession={() => setNewSessionOpen(true)}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white no-print">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {COMPANY_NAME} · {state.programName} · {state.cohort}
          </span>
          <span>
            {getActiveStudents(state.students).length} members · Updated{' '}
            {new Date(state.updatedAt).toLocaleTimeString(undefined, {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      </footer>

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        state={state}
        activeSession={activeSession}
        isAdmin={isAdmin}
        adminCodes={adminCodes}
        onOpenSelfCheckIn={(sessionId) => {
          setSelectedSessionId(sessionId);
          setSelfCheckInMode(true);
        }}
        onOpenAdmin={() => setActiveView('admin')}
        onToggleRequireCode={(sessionId, requireAccessCode) =>
          updateSession(sessionId, { requireAccessCode })
        }
        onRegenerateCode={regenerateCode}
      />

      <SessionFormModal
        open={newSessionOpen}
        onClose={() => setNewSessionOpen(false)}
        defaultSessionNumber={state.sessions.length + 1}
        onSubmit={handleCreateSession}
      />
    </div>
  );
}
