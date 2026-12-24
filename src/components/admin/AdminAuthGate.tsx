import React, { useState } from 'react';
import {
  Lock,
  ShieldCheck,
  KeyRound,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
  Mail,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { useWebsiteSettings } from '../../context/AdminSettingsContext';
import { setAdminSessionToken } from '../../utils/security';
import brandLogo from '../../assets/images/logo.webp';

interface AdminAuthGateProps {
  onSuccess?: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({ onSuccess }) => {
  const { authStatus, loginAdmin, setupAdminPassword, refreshAuthStatus } = useWebsiteSettings();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);

  // Email-verified password recovery state (when not env-managed)
  const [recoveryMode, setRecoveryMode] = useState<'none' | 'request' | 'verify'>('none');
  const [resetToken, setResetToken] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [recoveryInfo, setRecoveryInfo] = useState<string | null>(null);

  const handleRequestResetCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loading) return;
    setErrorMessage(null);
    setRecoveryInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/request-reset', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setResetToken(data.resetToken || '');
        setRecoveryMode('verify');
        setRecoveryInfo(
          data.message || 'Recovery code sent to the administrator notification email.'
        );
      } else {
        setErrorMessage(data.error || 'Could not dispatch recovery code.');
      }
    } catch {
      setErrorMessage('Unable to reach recovery service.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMessage(null);

    if (!resetCode.trim()) {
      setErrorMessage('Enter the verification code sent to your admin email.');
      return;
    }
    if (newResetPassword.trim().length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/confirm-reset', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken,
          code: resetCode.trim(),
          newPassword: newResetPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token) {
          setAdminSessionToken(data.token);
        }
        setResetToken('');
        setResetCode('');
        setNewResetPassword('');
        setConfirmResetPassword('');
        setRecoveryMode('none');
        setRecoveryInfo(null);
        await refreshAuthStatus();
        if (onSuccess) onSuccess();
      } else {
        setErrorMessage(data.error || 'Invalid or expired recovery code.');
      }
    } catch {
      setErrorMessage('Unable to verify recovery code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || isLocked || loading) return;

    setErrorMessage(null);

    if (authStatus.requiresSetup) {
      if (password.trim().length < 8) {
        setErrorMessage('Administrator password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }

      setLoading(true);
      try {
        const res = await setupAdminPassword(password);
        if (res.success) {
          setPassword('');
          setConfirmPassword('');
          if (onSuccess) onSuccess();
        } else {
          setErrorMessage(res.message || 'Could not initialize administrator password.');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await loginAdmin(password);
      if (res.success) {
        setFailedAttempts(0);
        setPassword('');
        if (onSuccess) onSuccess();
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setErrorMessage(res.message || 'Access denied. Invalid administrator credentials.');
        if (nextAttempts >= 5) {
          setIsLocked(true);
          setTimeout(() => {
            setIsLocked(false);
            setFailedAttempts(0);
          }, 15000);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  if (authStatus.loading) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-[#0c0c0e] border border-zinc-800 rounded-3xl p-8 text-center space-y-4">
          <Loader2 className="w-8 h-8 text-[#FFC400] animate-spin mx-auto" />
          <p className="text-sm text-zinc-300 font-semibold">
            Checking administrator session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[#0c0c0e] border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.9)] relative overflow-hidden text-center">
        {/* Subtle decorative glow */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#FFC400]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-zinc-800/20 rounded-full blur-3xl pointer-events-none" />

        {/* Brand Logo & Security Badge */}
        <div className="relative mx-auto mb-5 w-20 h-20">
          <div className="absolute -inset-1 bg-gradient-to-tr from-[#FFC400]/40 to-transparent rounded-full blur-md" />
          <div className="w-20 h-20 rounded-full bg-zinc-950 border-2 border-[#FFC400]/80 p-1 shadow-2xl relative flex items-center justify-center overflow-hidden">
            <img
              src={brandLogo || '/logo.png'}
              alt="Graphics Punching Logo"
              width={80}
              height={80}
              decoding="async"
              className="w-full h-full object-contain rounded-full"
              onError={(e) => {
                const target = e.currentTarget;
                if (!target.src.includes('/logo.png')) {
                  target.src = '/logo.png';
                } else {
                  target.src = '/favicon.png';
                }
              }}
            />
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#FFC400] text-black flex items-center justify-center shadow-lg border border-black font-bold">
            {authStatus.requiresSetup ? (
              <UserPlus className="w-3.5 h-3.5" />
            ) : recoveryMode !== 'none' ? (
              <Mail className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-display font-black text-white uppercase tracking-tight">
          {authStatus.requiresSetup
            ? 'Initialize Admin Account'
            : recoveryMode !== 'none'
            ? 'Recover Admin Access'
            : 'Admin Portal Authentication'}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-400 mt-2 max-w-xs mx-auto">
          {authStatus.requiresSetup
            ? 'First-time setup required. Create an encrypted server-side administrator password (minimum 8 characters) to lock this portal.'
            : recoveryMode === 'request'
            ? 'Send a single-use 15-minute verification code to the configured administrator notification email to reset your password.'
            : recoveryMode === 'verify'
            ? 'Enter the verification code from your administrator email and choose a new password.'
            : 'Authorized personnel only. Enter your administrator password to manage website settings, portfolio files, and email automations.'}
        </p>

        {recoveryMode === 'none' ? (
          /* Standard Login / Initial Setup Form */
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                <KeyRound className="w-4 h-4" />
              </div>

              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMessage(null);
                }}
                disabled={isLocked || loading}
                placeholder={authStatus.requiresSetup ? 'Create password (min 8 chars)' : '••••••••••••'}
                autoFocus
                autoComplete={authStatus.requiresSetup ? 'new-password' : 'current-password'}
                className={`w-full pl-10 pr-11 py-3 bg-zinc-950 border ${
                  errorMessage ? 'border-red-500 text-red-300' : 'border-zinc-800 focus:border-[#FFC400] text-white'
                } rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none transition-all placeholder:text-zinc-600 disabled:opacity-50`}
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {authStatus.requiresSetup && (
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setErrorMessage(null);
                  }}
                  disabled={isLocked || loading}
                  placeholder="Confirm administrator password"
                  autoComplete="new-password"
                  className={`w-full pl-10 pr-11 py-3 bg-zinc-950 border ${
                    errorMessage ? 'border-red-500 text-red-300' : 'border-zinc-800 focus:border-[#FFC400] text-white'
                  } rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none transition-all placeholder:text-zinc-600 disabled:opacity-50`}
                />
              </div>
            )}

            {errorMessage && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-red-400 animate-shake">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isLocked
                    ? 'Too many failed attempts. Temporary cooldown active.'
                    : errorMessage}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || isLocked || !password.trim() || (authStatus.requiresSetup && !confirmPassword.trim())}
              className="w-full bg-[#FFC400] hover:bg-[#ffcd1a] text-black font-extrabold text-xs uppercase tracking-wider py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,196,0,0.25)] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>
                {loading
                  ? 'Verifying...'
                  : authStatus.requiresSetup
                  ? 'Set Password & Unlock Portal'
                  : 'Unlock Admin Portal'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {!authStatus.requiresSetup && !authStatus.envManaged && (
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setRecoveryInfo(null);
                  setRecoveryMode('request');
                }}
                className="text-xs text-zinc-400 hover:text-[#FFC400] underline underline-offset-4 transition-colors cursor-pointer"
              >
                Forgot password? Reset via verified email
              </button>
            )}
          </form>
        ) : recoveryMode === 'request' ? (
          <form onSubmit={handleRequestResetCode} className="mt-6 space-y-4">
            {errorMessage && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#FFC400] hover:bg-[#ffcd1a] text-black font-extrabold text-xs uppercase tracking-wider py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,196,0,0.25)] transition-all cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-4 h-4" />
              <span>{loading ? 'Sending Verification Code...' : 'Email Recovery Code'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRecoveryMode('none');
                setErrorMessage(null);
              }}
              className="w-full py-2 text-xs text-zinc-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset} className="mt-6 space-y-3.5">
            {recoveryInfo && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 rounded-xl p-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{recoveryInfo}</span>
              </div>
            )}

            <input
              type="text"
              value={resetCode}
              onChange={(e) => {
                setResetCode(e.target.value.toUpperCase());
                setErrorMessage(null);
              }}
              disabled={loading}
              placeholder="8-CHAR RECOVERY CODE"
              autoFocus
              className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 focus:border-[#FFC400] text-white rounded-xl text-sm font-mono tracking-widest text-center uppercase focus:outline-none"
            />

            <input
              type="password"
              value={newResetPassword}
              onChange={(e) => {
                setNewResetPassword(e.target.value);
                setErrorMessage(null);
              }}
              disabled={loading}
              placeholder="New password (min 8 chars)"
              autoComplete="new-password"
              className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 focus:border-[#FFC400] text-white rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none"
            />

            <input
              type="password"
              value={confirmResetPassword}
              onChange={(e) => {
                setConfirmResetPassword(e.target.value);
                setErrorMessage(null);
              }}
              disabled={loading}
              placeholder="Confirm new password"
              autoComplete="new-password"
              className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 focus:border-[#FFC400] text-white rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none"
            />

            {errorMessage && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#FFC400] hover:bg-[#ffcd1a] text-black font-extrabold text-xs uppercase tracking-wider py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <span>{loading ? 'Updating Password...' : 'Reset Password & Unlock'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => handleRequestResetCode()}
                disabled={loading}
                className="text-zinc-400 hover:text-[#FFC400] cursor-pointer"
              >
                Resend code
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode('none');
                  setErrorMessage(null);
                }}
                className="text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign In</span>
              </button>
            </div>
          </form>
        )}

        {/* Security Assurance Footer */}
        <div className="mt-6 pt-5 border-t border-zinc-850 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
          <span>
            {authStatus.envManaged
              ? 'Managed via Server Environment (ADMIN_PASSWORD)'
              : 'Server-Verified Scrypt & Signed Session Gate'}
          </span>
        </div>
      </div>
    </div>
  );
};
