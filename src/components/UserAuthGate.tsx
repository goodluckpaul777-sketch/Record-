import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogIn, UserPlus } from 'lucide-react';
import { COMPANY_LOGO_URL, COMPANY_NAME } from '../lib/brand';

type AuthMode = 'create' | 'signin';

interface UserAuthGateProps {
  hasUsers: boolean;
  authLoaded: boolean;
  onRegister: (name: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onLogin: (name: string, password: string) => Promise<{ ok: boolean; error?: string }>;
}

export function UserAuthGate({ hasUsers, authLoaded, onRegister, onLogin }: UserAuthGateProps) {
  const [mode, setMode] = useState<AuthMode>(hasUsers ? 'signin' : 'create');
  const initializedRef = useRef(false);

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoaded && !initializedRef.current) {
      initializedRef.current = true;
      setMode(hasUsers ? 'signin' : 'create');
    }
  }, [authLoaded, hasUsers]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setConfirmPassword('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (mode === 'create') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setBusy(true);
      const res = await onRegister(trimmedName, password);
      setBusy(false);
      if (!res.ok) {
        setError(res.error || 'Could not create your account.');
      }
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setBusy(true);
    const res = await onLogin(trimmedName, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Incorrect name or password.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto">
        {!authLoaded ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
            <div className="h-12 w-36 bg-slate-100 rounded-lg animate-pulse" />
            <div className="space-y-2">
              <div className="h-7 w-48 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
            </div>
            <div className="space-y-3 pt-2">
              <div className="h-11 w-full bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-11 w-full bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-11 w-full bg-slate-200 rounded-lg animate-pulse" />
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs"
            noValidate
          >
            <div className="space-y-3">
              <img
                src={COMPANY_LOGO_URL}
                alt={COMPANY_NAME}
                className="h-12 w-auto object-contain mix-blend-multiply"
              />

              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  {mode === 'create' ? 'Create your account' : 'Sign in'}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {mode === 'create'
                    ? 'Enter your name and choose a password to get started. Next time you visit, you can simply sign in.'
                    : `Welcome back. Enter your name and password to continue to ${COMPANY_NAME}.`}
                </p>
              </div>

              <div
                className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg"
                role="tablist"
                aria-label="Account access mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  onClick={() => switchMode('create')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    mode === 'create'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Create</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>Sign in</span>
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Your name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  {mode === 'create' ? 'Password (min. 6 characters)' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'create' ? 'Create a password' : 'Enter your password'}
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {mode === 'create' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
                  />
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !name.trim() || !password}
              className="w-full py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              {busy
                ? mode === 'create'
                  ? 'Creating account...'
                  : 'Signing in...'
                : mode === 'create'
                ? 'Create account'
                : 'Sign in'}
            </button>

            <p className="text-center text-xs text-slate-500">
              {mode === 'create' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              ) : (
                <>
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('create')}
                    className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              )}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
