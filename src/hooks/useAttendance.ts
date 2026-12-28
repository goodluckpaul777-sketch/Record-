import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Announcement,
  AttendanceState,
  AttendanceStatus,
  MemberPrivateDetails,
  TrainingSession,
} from '../types/attendance';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting';

interface ApiPayload {
  state?: AttendanceState;
  announcements?: Announcement[];
  session?: TrainingSession;
  codes?: Record<string, string>;
  memberDetails?: Record<string, MemberPrivateDetails>;
  added?: number;
  archivedCount?: number;
  viewers?: number;
  error?: string;
}

interface AdminStatusPayload {
  isConfigured: boolean;
  authenticated: boolean;
  codes?: Record<string, string>;
  memberDetails?: Record<string, MemberPrivateDetails>;
  token?: string;
  error?: string;
}

export interface AppUserProfile {
  id: string;
  name: string;
  createdAt: string;
}

interface UserAuthPayload {
  hasUsers: boolean;
  authenticated: boolean;
  user: AppUserProfile | null;
  token?: string;
  error?: string;
}

const BACKUP_KEY = 'rollcall_state_backup_v1';

export function useAttendance() {
  const [state, setState] = useState<AttendanceState | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [viewers, setViewers] = useState<number>(1);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  // User and admin tokens and verified weekly codes live strictly in React memory
  const [userToken, setUserToken] = useState<string>('');
  const [user, setUser] = useState<AppUserProfile | null>(null);
  const [hasUsers, setHasUsers] = useState<boolean>(false);
  const [authLoaded, setAuthLoaded] = useState<boolean>(false);

  const [adminToken, setAdminToken] = useState<string>('');
  const [verifiedCodes, setVerifiedCodes] = useState<Record<string, string>>({});

  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminCodes, setAdminCodes] = useState<Record<string, string>>({});
  const [memberDetails, setMemberDetails] = useState<Record<string, MemberPrivateDetails>>({});
  const [adminLoaded, setAdminLoaded] = useState<boolean>(false);

  const mountedRef = useRef(true);

  const saveVerifiedCode = useCallback((sessionId: string, code: string) => {
    setVerifiedCodes((prev) => ({ ...prev, [sessionId]: code.trim() }));
  }, []);

  const clearVerifiedCode = useCallback((sessionId: string) => {
    setVerifiedCodes((prev) => {
      if (!(sessionId in prev)) return prev;
      const next = { ...prev };
      delete next[sessionId];
      return next;
    });
  }, []);

  const applyState = useCallback((next: AttendanceState) => {
    setState(next);
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const data = (await res.json()) as ApiPayload;
      if (!mountedRef.current || !data.state) return;
      setState((curr) => curr ?? data.state ?? null);
      if (typeof data.viewers === 'number') setViewers(data.viewers);
    } catch {
      if (!mountedRef.current) return;
      try {
        const cached = localStorage.getItem(BACKUP_KEY);
        if (cached) {
          setState((curr) => curr ?? (JSON.parse(cached) as AttendanceState));
        }
      } catch {
        // No cached copy available
      }
    }
  }, []);

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await fetch('/api/announcements');
      if (!res.ok) return;
      const data = (await res.json()) as { announcements?: Announcement[] };
      if (!mountedRef.current || !Array.isArray(data.announcements)) return;
      setAnnouncements(data.announcements);
    } catch {
      // Ignore network failure on initial notice load
    }
  }, []);

  // Refresh front-page user auth status on mount and whenever userToken changes
  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (userToken) headers.Authorization = `Bearer ${userToken}`;

    fetch('/api/auth/status', { headers })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Auth status failed'))))
      .then((data: UserAuthPayload) => {
        if (cancelled || !mountedRef.current) return;
        setHasUsers(Boolean(data.hasUsers));
        if (data.authenticated && data.user) {
          setUser(data.user);
        } else {
          setUser(null);
          if (userToken) setUserToken('');
        }
        setAuthLoaded(true);
      })
      .catch(() => {
        if (!cancelled && mountedRef.current) setAuthLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [userToken]);

  // Refresh admin status on mount and whenever token changes
  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (adminToken) headers.Authorization = `Bearer ${adminToken}`;

    fetch('/api/admin/status', { headers })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Status check failed'))))
      .then((data: AdminStatusPayload) => {
        if (cancelled || !mountedRef.current) return;
        setAdminConfigured(Boolean(data.isConfigured));
        setIsAdmin(Boolean(data.authenticated));
        setAdminCodes(data.authenticated && data.codes ? data.codes : {});
        setMemberDetails(data.authenticated && data.memberDetails ? data.memberDetails : {});
        if (adminToken && !data.authenticated) {
          setAdminToken('');
        }
        setAdminLoaded(true);
      })
      .catch(() => {
        if (!cancelled && mountedRef.current) setAdminLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [adminToken]);

  useEffect(() => {
    mountedRef.current = true;
    let source: EventSource | null = null;

    const connect = () => {
      setConnection((prev) => (prev === 'connecting' ? 'connecting' : 'reconnecting'));
      source = new EventSource('/api/events');

      source.addEventListener('init', (event: MessageEvent) => {
        if (!mountedRef.current) return;
        try {
          const payload = JSON.parse(event.data) as { state: AttendanceState; viewers: number };
          applyState(payload.state);
          setViewers(payload.viewers);
          setConnection('live');
          setError(null);
        } catch {
          setError('Unable to parse initial attendance data.');
        }
      });

      source.addEventListener('state', (event: MessageEvent) => {
        if (!mountedRef.current) return;
        try {
          const payload = JSON.parse(event.data) as { state: AttendanceState; viewers?: number };
          applyState(payload.state);
          if (typeof payload.viewers === 'number') setViewers(payload.viewers);
          setConnection('live');
          setError(null);
        } catch {
          // Ignore malformed event frame
        }
      });

      source.addEventListener('presence', (event: MessageEvent) => {
        if (!mountedRef.current) return;
        try {
          const payload = JSON.parse(event.data) as { viewers: number };
          if (typeof payload.viewers === 'number') setViewers(payload.viewers);
        } catch {
          // Ignore malformed event frame
        }
      });

      source.addEventListener('announcements', (event: MessageEvent) => {
        if (!mountedRef.current) return;
        try {
          const payload = JSON.parse(event.data) as { announcements?: Announcement[] };
          if (Array.isArray(payload.announcements)) setAnnouncements(payload.announcements);
        } catch {
          // Ignore malformed event frame
        }
      });

      source.onerror = () => {
        if (!mountedRef.current) return;
        setConnection('reconnecting');
      };
    };

    connect();

    void fetchInitialState();
    void fetchAnnouncements();

    return () => {
      mountedRef.current = false;
      source?.close();
    };
  }, [applyState, fetchAnnouncements, fetchInitialState]);

  const retryLoad = useCallback(() => {
    void fetchInitialState();
    void fetchAnnouncements();
  }, [fetchAnnouncements, fetchInitialState]);

  const mutate = useCallback(
    async (
      url: string,
      options: RequestInit,
      key?: string,
      useAdminAuth = false
    ): Promise<ApiPayload | null> => {
      if (key) setPendingKey(key);
      setError(null);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...((options.headers as Record<string, string> | undefined) ?? {}),
        };
        if (useAdminAuth && adminToken) {
          headers.Authorization = `Bearer ${adminToken}`;
        }

        const res = await fetch(url, {
          ...options,
          headers,
        });
        const data = (await res.json()) as ApiPayload;
        if (!res.ok) {
          if (res.status === 401 && useAdminAuth) {
            setIsAdmin(false);
            setAdminCodes({});
            setMemberDetails({});
            setAdminToken('');
          }
          throw new Error(data.error || 'Could not save changes.');
        }
        if (data.state && mountedRef.current) {
          applyState(data.state);
        }
        if (Array.isArray(data.announcements) && mountedRef.current) {
          setAnnouncements(data.announcements);
        }
        if (data.codes && mountedRef.current) {
          setAdminCodes(data.codes);
        }
        if (data.memberDetails && mountedRef.current) {
          setMemberDetails(data.memberDetails);
        }
        return data;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Network error while saving.';
        if (mountedRef.current) setError(message);
        return null;
      } finally {
        if (mountedRef.current && key) setPendingKey(null);
      }
    },
    [adminToken, applyState]
  );

  // Front-page user auth helpers
  const registerUser = useCallback(
    async (name: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, password }),
        });
        const data = (await res.json()) as UserAuthPayload;
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Could not create your account.' };
        }
        setUserToken(data.token);
        setUser(data.user);
        setHasUsers(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while creating account.' };
      }
    },
    []
  );

  const loginUser = useCallback(
    async (name: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, password }),
        });
        const data = (await res.json()) as UserAuthPayload;
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Incorrect name or password.' };
        }
        setUserToken(data.token);
        setUser(data.user);
        setHasUsers(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while signing in.' };
      }
    },
    []
  );

  // Admin auth helpers
  const setupAdmin = useCallback(async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as AdminStatusPayload;
      if (!res.ok || !data.token) {
        return { ok: false, error: data.error || 'Could not set up admin passcode.' };
      }
      setAdminToken(data.token);
      setAdminConfigured(true);
      setIsAdmin(true);
      setAdminCodes(data.codes ?? {});
      setMemberDetails(data.memberDetails ?? {});
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while setting up Admin Portal.' };
    }
  }, []);

  const loginAdmin = useCallback(async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as AdminStatusPayload;
      if (!res.ok || !data.token) {
        return { ok: false, error: data.error || 'Incorrect admin passcode.' };
      }
      setAdminToken(data.token);
      setAdminConfigured(true);
      setIsAdmin(true);
      setAdminCodes(data.codes ?? {});
      setMemberDetails(data.memberDetails ?? {});
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while signing in.' };
    }
  }, []);

  const logoutAdmin = useCallback(async () => {
    try {
      if (adminToken) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      }
    } catch {
      // Ignore logout network failure
    } finally {
      setAdminToken('');
      setIsAdmin(false);
      setAdminCodes({});
      setMemberDetails({});
    }
  }, [adminToken]);

  const logoutUser = useCallback(async () => {
    try {
      if (userToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${userToken}` },
        });
      }
    } catch {
      // Ignore logout network failure
    } finally {
      setUserToken('');
      setUser(null);
      await logoutAdmin();
    }
  }, [logoutAdmin, userToken]);

  const changeAdminPasscode = useCallback(
    async (currentPasscode: string, newPasscode: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/admin/change-passcode', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ currentPasscode, newPasscode }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not update admin passcode.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while updating passcode.' };
      }
    },
    [adminToken]
  );

  const markAttendance = useCallback(
    async (
      sessionId: string,
      studentId: string,
      status?: AttendanceStatus,
      note?: string,
      timestamp?: string | null
    ) => {
      const code = verifiedCodes[sessionId] ?? '';
      if (!isAdmin && !code) {
        setError('Enter the training code shared by your Admin to mark attendance.');
        return false;
      }

      const previous = state;
      if (state) {
        const now = new Date().toISOString();
        const nextSessions = state.sessions.map((ses) => {
          if (ses.id !== sessionId) return ses;
          const prevRec = ses.records[studentId] ?? {
            status: 'unmarked' as AttendanceStatus,
            timestamp: null,
            note: '',
          };
          const nextStatus = status ?? prevRec.status;
          let nextTimestamp = prevRec.timestamp;
          if (timestamp !== undefined) {
            nextTimestamp = timestamp;
          } else if (nextStatus === 'unmarked') {
            nextTimestamp = null;
          } else if (status !== undefined && status !== prevRec.status) {
            nextTimestamp = now;
          } else if (!prevRec.timestamp) {
            nextTimestamp = now;
          }
          return {
            ...ses,
            records: {
              ...ses.records,
              [studentId]: {
                ...prevRec,
                status: nextStatus,
                timestamp: nextTimestamp,
                markedAt: nextStatus === 'unmarked' ? null : prevRec.markedAt ?? now,
                trainingDate: nextStatus === 'unmarked' ? null : ses.date,
                note: note !== undefined ? note : prevRec.note,
              },
            },
          };
        });
        setState({ ...state, sessions: nextSessions });
      }

      const body: {
        status?: AttendanceStatus;
        note?: string;
        timestamp?: string | null;
        code?: string;
      } = {};
      if (status !== undefined) body.status = status;
      if (note !== undefined) body.note = note;
      if (timestamp !== undefined) body.timestamp = timestamp;
      if (code) body.code = code;

      const result = await mutate(
        `/api/sessions/${encodeURIComponent(sessionId)}/records/${encodeURIComponent(studentId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
        `${sessionId}:${studentId}`,
        isAdmin
      );

      if (!result && previous && mountedRef.current) {
        setState(previous);
        if (!isAdmin) clearVerifiedCode(sessionId);
      }
      return Boolean(result);
    },
    [clearVerifiedCode, isAdmin, mutate, state, verifiedCodes]
  );

  const bulkMark = useCallback(
    async (sessionId: string, status: AttendanceStatus, onlyUnmarked: boolean) => {
      if (!isAdmin) {
        setError('Only admins can bulk-mark attendance.');
        return false;
      }
      const result = await mutate(
        `/api/sessions/${encodeURIComponent(sessionId)}/mark-all`,
        { method: 'POST', body: JSON.stringify({ status, onlyUnmarked }) },
        `bulk:${sessionId}`,
        true
      );
      return Boolean(result);
    },
    [isAdmin, mutate]
  );

  const addStudent = useCallback(
    async (payload: {
      name: string;
      role: string;
      email: string;
      phone?: string;
      weight?: string;
      age?: string;
      dateOfBirth?: string;
    }) => {
      const result = await mutate(
        '/api/students',
        { method: 'POST', body: JSON.stringify(payload) },
        'add-student',
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const updateStudent = useCallback(
    async (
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
    ) => {
      const result = await mutate(
        `/api/students/${encodeURIComponent(studentId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        `edit-student:${studentId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const setStudentArchived = useCallback(
    async (studentId: string, archived: boolean) => {
      const result = await mutate(
        `/api/students/${encodeURIComponent(studentId)}`,
        { method: 'PATCH', body: JSON.stringify({ archived }) },
        `archive-student:${studentId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const addProgressLog = useCallback(
    async (
      studentId: string,
      payload: { date?: string; weight?: string; note: string }
    ) => {
      const result = await mutate(
        `/api/students/${encodeURIComponent(studentId)}/progress`,
        { method: 'POST', body: JSON.stringify(payload) },
        `progress-add:${studentId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const deleteProgressLog = useCallback(
    async (studentId: string, entryId: string) => {
      const result = await mutate(
        `/api/students/${encodeURIComponent(studentId)}/progress/${encodeURIComponent(entryId)}`,
        { method: 'DELETE' },
        `progress-del:${entryId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const deleteStudent = useCallback(
    async (studentId: string) => {
      const result = await mutate(
        `/api/students/${encodeURIComponent(studentId)}`,
        { method: 'DELETE' },
        `delete-student:${studentId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const createSession = useCallback(
    async (payload: {
      title: string;
      date: string;
      startTime: string;
      endTime: string;
      location: string;
      instructor: string;
    }) => {
      const result = await mutate(
        '/api/sessions',
        { method: 'POST', body: JSON.stringify(payload) },
        'create-session',
        true
      );
      return result?.session ?? null;
    },
    [mutate]
  );

  const generateMonthFridays = useCallback(
    async (year: number, month: number): Promise<number | null> => {
      const result = await mutate(
        '/api/sessions/generate-month',
        { method: 'POST', body: JSON.stringify({ year, month }) },
        'generate-month',
        true
      );
      return result ? (result.added ?? 0) : null;
    },
    [mutate]
  );

  const updateSession = useCallback(
    async (
      sessionId: string,
      payload: Partial<
        Pick<
          TrainingSession,
          | 'title'
          | 'date'
          | 'startTime'
          | 'endTime'
          | 'location'
          | 'instructor'
          | 'locked'
          | 'accessCode'
          | 'requireAccessCode'
          | 'meetUrl'
          | 'meetCode'
          | 'topic'
          | 'notes'
          | 'resourceUrl'
          | 'recordingUrl'
          | 'archived'
          | 'archivedAt'
        >
      >
    ) => {
      const result = await mutate(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        `update-session:${sessionId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const setSessionArchived = useCallback(
    async (sessionId: string, archived: boolean) => {
      return updateSession(sessionId, { archived });
    },
    [updateSession]
  );

  const archiveOlderSessions = useCallback(
    async (months = 5): Promise<number | null> => {
      const result = await mutate(
        '/api/sessions/archive-older',
        { method: 'POST', body: JSON.stringify({ months }) },
        'archive-older',
        true
      );
      return result ? (result.archivedCount ?? 0) : null;
    },
    [mutate]
  );

  const regenerateCode = useCallback(
    async (sessionId: string) => {
      const result = await mutate(
        `/api/sessions/${encodeURIComponent(sessionId)}/regenerate-code`,
        { method: 'POST' },
        `regen-code:${sessionId}`,
        true
      );
      return result?.codes?.[sessionId] ?? null;
    },
    [mutate]
  );

  const verifyCheckInCode = useCallback(
    async (
      sessionId: string,
      code: string
    ): Promise<{ ok: boolean; error?: string; trainingDate?: string; codeDateTag?: string }> => {
      try {
        const res = await fetch(`/api/checkin/${encodeURIComponent(sessionId)}/verify-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = (await res.json()) as {
          verified?: boolean;
          trainingDate?: string;
          codeDateTag?: string;
          error?: string;
        };
        if (!res.ok || !data.verified) {
          return { ok: false, error: data.error || 'Invalid training code.' };
        }
        saveVerifiedCode(sessionId, code.trim());
        return { ok: true, trainingDate: data.trainingDate, codeDateTag: data.codeDateTag };
      } catch {
        return { ok: false, error: 'Could not verify code right now. Please try again.' };
      }
    },
    [saveVerifiedCode]
  );

  const selfCheckInRegister = useCallback(
    async (
      sessionId: string,
      payload: {
        studentId: string;
        status: 'present' | 'absent';
        code: string;
        note?: string;
        timestamp?: string;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (adminToken) headers.Authorization = `Bearer ${adminToken}`;

        const res = await fetch(`/api/checkin/${encodeURIComponent(sessionId)}/register`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as ApiPayload;
        if (!res.ok) {
          return { ok: false, error: data.error || 'Unable to register attendance.' };
        }
        if (data.state && mountedRef.current) {
          applyState(data.state);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while registering. Please try again.' };
      }
    },
    [adminToken, applyState]
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      const result = await mutate(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        { method: 'DELETE' },
        `delete-session:${sessionId}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const updateProgram = useCallback(
    async (payload: { programName: string; cohort: string }) => {
      const result = await mutate(
        '/api/program',
        { method: 'PATCH', body: JSON.stringify(payload) },
        'update-program',
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const resetDemo = useCallback(async () => {
    const result = await mutate('/api/reset-demo', { method: 'POST' }, 'reset-demo', true);
    return Boolean(result);
  }, [mutate]);

  const createAnnouncement = useCallback(
    async (payload: { title: string; body: string; pinned: boolean }) => {
      const result = await mutate(
        '/api/announcements',
        { method: 'POST', body: JSON.stringify(payload) },
        'create-announcement',
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const updateAnnouncement = useCallback(
    async (id: string, payload: { title?: string; body?: string; pinned?: boolean }) => {
      const result = await mutate(
        `/api/announcements/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        `update-announcement:${id}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      const result = await mutate(
        `/api/announcements/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        `delete-announcement:${id}`,
        true
      );
      return Boolean(result);
    },
    [mutate]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    state,
    announcements,
    viewers,
    connection,
    error,
    retryLoad,
    pendingKey,
    clearError,
    // Front-page user auth state
    user,
    hasUsers,
    authLoaded,
    registerUser,
    loginUser,
    logoutUser,
    // Admin & verified code state
    adminConfigured,
    isAdmin,
    adminLoaded,
    adminCodes,
    memberDetails,
    verifiedCodes,
    saveVerifiedCode,
    clearVerifiedCode,
    setupAdmin,
    loginAdmin,
    logoutAdmin,
    changeAdminPasscode,
    // Actions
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
  };
}
