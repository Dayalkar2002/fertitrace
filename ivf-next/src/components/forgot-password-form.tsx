'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

export function ForgotPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const initialEmail = (searchParams.get('email') || '').trim();

  // Request reset link state
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  // Verify & reset password state (when opened with ?token=)
  const [verifying, setVerifying] = useState(Boolean(token));
  const [tokenValid, setTokenValid] = useState(false);
  const [tokenEmail, setTokenEmail] = useState('');
  const [tokenUserName, setTokenUserName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetDoneMessage, setResetDoneMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setVerifying(false);
      setTokenValid(false);
      return;
    }

    let cancelled = false;
    setVerifying(true);
    setError('');

    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          email?: string;
          userName?: string;
          message?: string;
        };
        if (cancelled) return;
        if (res.ok && data.valid) {
          setTokenValid(true);
          setTokenEmail(data.email || '');
          setTokenUserName(data.userName || '');
        } else {
          setTokenValid(false);
          setError(data.message || 'This password reset link is invalid or has expired.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTokenValid(false);
          setError('Unable to verify password reset link.');
        }
      })
      .finally(() => {
        if (!cancelled) setVerifying(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleRequestReset(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSentMessage('');

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Please enter your registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
      };
      if (!res.ok || !data.success) {
        setError(data.message || 'Could not send reset link.');
        return;
      }
      setSentMessage(data.message || `Password reset link sent to ${trimmed}.`);
    } catch {
      setError('Network error while sending reset email.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (newPassword.trim().length < 4) {
      setError('New password must be at least 4 characters long.');
      return;
    }
    if (newPassword.trim().length > 50) {
      setError('Password cannot exceed 50 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
      };
      if (!res.ok || !data.success) {
        setError(data.message || 'Could not update password.');
        return;
      }
      setResetDoneMessage(data.message || 'Password updated successfully.');
      setTimeout(() => {
        router.push('/login');
      }, 2200);
    } catch {
      setError('Network error while updating password.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    'h-11 w-full rounded-xl border border-slate-200/90 bg-white pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-all duration-200 focus:border-[#6345A6] focus:ring-4 focus:ring-[#6345A6]/10 disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="relative w-full">
      {submitting && (
        <div className="absolute -top-7 -left-7 -right-7 h-1 bg-purple-100 overflow-hidden rounded-t-[32px]">
          <div className="h-full bg-gradient-to-r from-[#6345A6] to-[#8b5cf6] animate-pulse w-full" />
        </div>
      )}

      {/* Header Icon Badge */}
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#6345A6] via-[#7c3aed] to-[#9333ea] text-white shadow-lg shadow-purple-600/30">
          <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            {token ? (
              <>
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 9.9-1" />
              </>
            ) : (
              <>
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </>
            )}
          </svg>
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-800">
          {token ? 'Reset Password' : 'Forgot Password?'}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {token
            ? 'Create a new login password for your FERTITRACE account.'
            : 'Enter your registered email ID to receive a reset link.'}
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-600 text-center">
          {error}
        </div>
      )}

      {/* Mode A: Email link verification / Reset Password */}
      {token ? (
        verifying ? (
          <div className="py-6 text-center text-xs font-medium text-slate-500">
            Verifying your password reset link…
          </div>
        ) : resetDoneMessage ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-xs font-semibold text-emerald-700">
              {resetDoneMessage}
            </div>
            <Link
              href="/login"
              className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#6345A6] via-[#7c3aed] to-[#8b5cf6] text-sm font-semibold text-white shadow-md shadow-purple-600/25 hover:from-[#543993] hover:to-[#7033a5] transition"
            >
              Sign In Now →
            </Link>
          </div>
        ) : !tokenValid ? (
          <div className="space-y-3 pt-1">
            <Link
              href="/forgot-password"
              className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#6345A6] via-[#7c3aed] to-[#8b5cf6] text-sm font-semibold text-white shadow-md shadow-purple-600/25 hover:from-[#543993] hover:to-[#7033a5] transition"
            >
              Request New Reset Link
            </Link>
            <div className="text-center">
              <Link href="/login" className="text-xs font-semibold text-[#6345A6] hover:underline">
                ← Back to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} noValidate className="space-y-4">
            <div className="rounded-xl border border-purple-100 bg-purple-50/70 px-3.5 py-2.5 text-xs">
              <div className="font-semibold text-purple-950">{tokenUserName || 'FERTITRACE User'}</div>
              <div className="font-mono text-[11px] text-purple-700">{tokenEmail}</div>
            </div>

            <div>
              <div className="relative group">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 group-focus-within:text-[#6345A6]">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="New Password"
                  value={newPassword}
                  disabled={submitting}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            <div>
              <div className="relative group">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 group-focus-within:text-[#6345A6]">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="Confirm New Password"
                  value={confirmPassword}
                  disabled={submitting}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#6345A6] via-[#7c3aed] to-[#8b5cf6] hover:from-[#543993] hover:to-[#7033a5] text-sm font-semibold text-white shadow-md shadow-purple-600/25 transition disabled:opacity-70"
            >
              {submitting ? 'Updating Password…' : 'Change Password'}
            </button>

            <div className="text-center pt-1">
              <Link href="/login" className="text-xs font-semibold text-[#6345A6] hover:underline">
                ← Back to Login
              </Link>
            </div>
          </form>
        )
      ) : sentMessage ? (
        /* Mode B Success: Email Sent */
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-xs font-semibold text-emerald-700 leading-relaxed">
            {sentMessage}
          </div>
          <button
            type="button"
            onClick={() => {
              setSentMessage('');
              setError('');
            }}
            className="flex h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Send Another Link
          </button>
          <div className="text-center">
            <Link href="/login" className="text-xs font-semibold text-[#6345A6] hover:underline">
              ← Back to Login
            </Link>
          </div>
        </div>
      ) : (
        /* Mode B Form: Request Reset Email */
        <form onSubmit={handleRequestReset} noValidate className="space-y-4">
          <div>
            <div className="relative group">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 group-focus-within:text-[#6345A6]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
              </div>
              <input
                type="email"
                placeholder="Enter registered email (e.g. user@gmail.com)"
                value={email}
                disabled={submitting}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className={inputCls}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#6345A6] via-[#7c3aed] to-[#8b5cf6] hover:from-[#543993] hover:to-[#7033a5] text-sm font-semibold text-white shadow-md shadow-purple-600/25 transition disabled:opacity-70"
          >
            {submitting ? 'Sending Reset Link…' : 'Send Reset Link'}
          </button>

          <div className="text-center pt-1">
            <Link href="/login" className="text-xs font-semibold text-[#6345A6] hover:underline">
              ← Back to Login
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
