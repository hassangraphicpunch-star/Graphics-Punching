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
} from 'lucide-react';
import { useWebsiteSettings } from '../../context/AdminSettingsContext';
import brandLogo from '../../assets/images/logo.png';

interface AdminAuthGateProps {
  onSuccess?: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({ onSuccess }) => {
  const { authStatus, loginAdmin, setupAdminPassword } = useWebsiteSettings();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);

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
            {authStatus.requiresSetup ? <UserPlus className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-display font-black text-white uppercase tracking-tight">
          {authStatus.requiresSetup ? 'Initialize Admin Account' : 'Admin Portal Authentication'}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-400 mt-2 max-w-xs mx-auto">
          {authStatus.requiresSetup
            ? 'First-time setup required. Create an encrypted server-side administrator password (minimum 8 characters) to lock this portal.'
            : 'Authorized personnel only. Enter your administrator password to manage website settings, portfolio files, and email automations.'}
        </p>

        {/* Form */}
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
        </form>

        {/* Security Assurance Footer */}
        <div className="mt-6 pt-5 border-t border-zinc-850 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
          <span>Server-Verified Scrypt &amp; Signed Session Gate</span>
        </div>
      </div>
    </div>
  );
};
