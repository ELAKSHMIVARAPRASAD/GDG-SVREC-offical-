import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import { googleSignIn, googleSignOut, initGoogleAuth, isSvrecEmail } from '../lib/firebase';
import type { AuthUser, Domain } from '../types';
import { BrandMark } from './BrandMark';
import { EmailReviewField, PasswordToggleInput } from './EmailReviewField';
import { GoogleSignInButton } from './GoogleSignInButton';

export type AuthModalTab = 'login' | 'register' | 'forgot-password' | 'change-password';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: AuthModalTab;
  onClose: () => void;
  currentUser: AuthUser | null;
  onAuthChange: (user: AuthUser | null, message: string) => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

type RegistrationAccountType = 'community' | 'admin';

const ACADEMIC_PROGRAMS = [
  'Computer Science & Engineering',
  'Artificial Intelligence & ML',
  'Artificial Intelligence',
  'Data Science',
  'Electronics & Communication',
  'Electrical & Electronics',
  'Mechanical Engineering',
  'Civil Engineering',
  'Other Engineering / Campus Program',
];

function isValidSvrecEmail(value: string): boolean {
  return isSvrecEmail(value);
}

export function AuthModal({
  isOpen,
  initialTab = 'login',
  onClose,
  currentUser,
  onAuthChange,
  onNotify,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [adminSlotAvailable, setAdminSlotAvailable] = useState(false);
  const [googleUser, setGoogleUser] = useState<User | null>(null);

  // Registration state (public visitors strictly register as Community Member)
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAccountType, setRegAccountType] = useState<RegistrationAccountType>('community');
  const [regDomain, setRegDomain] = useState<Domain>('Technical');
  const [regDept, setRegDept] = useState('');
  const [regYear, setRegYear] = useState('2nd Year');
  const [regProfileKind, setRegProfileKind] = useState<'svrec' | 'other_college' | 'outsider'>('svrec');
  const [regRollNumber, setRegRollNumber] = useState('');
  const [regCollegeName, setRegCollegeName] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regLinkedin, setRegLinkedin] = useState('');
  const [regGithub, setRegGithub] = useState('');

  // Change Password state (for signed-in user)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Forgot Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCodeSent, setForgotCodeSent] = useState(false);
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');

  useEffect(() => {
    return initGoogleAuth((u) => setGoogleUser(u));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setInfoMessage('');
    if (initialTab === 'change-password' && !currentUser) {
      setTab('login');
    } else {
      setTab(initialTab);
    }
    apiRequest<{ adminSlotAvailable: boolean }>('/api/auth/admin-slot')
      .then((res) => {
        setAdminSlotAvailable(res.adminSlotAvailable);
        if (!res.adminSlotAvailable) {
          setRegAccountType('community');
        }
      })
      .catch(() => {
        setAdminSlotAvailable(false);
      });
  }, [isOpen, initialTab, currentUser]);

  async function handleGoogleConnect() {
    setLoading(true);
    setError('');
    try {
      let activeGoogleUser = googleUser;
      if (!activeGoogleUser) {
        const resAuth = await googleSignIn();
        activeGoogleUser = resAuth.user;
      }
      if (activeGoogleUser.email && !regEmail) setRegEmail(activeGoogleUser.email);
      if (activeGoogleUser.displayName && !regName) setRegName(activeGoogleUser.displayName);
      if (activeGoogleUser.email && !email) setEmail(activeGoogleUser.email);

      let idToken = await activeGoogleUser.getIdToken(true);
      if (!idToken) {
        const resAuth = await googleSignIn();
        activeGoogleUser = resAuth.user;
        idToken = await activeGoogleUser.getIdToken(true);
      }

      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/firebase-login', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setAuthToken(res.token);
      onAuthChange(
        res.user,
        res.user.role === 'admin'
          ? `Admin signed in: Welcome, ${res.user.name}`
          : `Welcome, ${res.user.name}`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Google account.');
    } finally {
      setLoading(false);
    }
  }

  if (!isOpen) return null;

  async function handleSignOut() {
    setLoading(true);
    setError('');
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
      setAuthToken(null);
      onAuthChange(null, 'Signed out. Browsing as Guest Visitor.');
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (!isValidSvrecEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      setAuthToken(res.token);
      setEmail('');
      setPassword('');
      onAuthChange(res.user, `Welcome back, ${res.user.name}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (!isValidSvrecEmail(regEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    const cleanRoll = regRollNumber.trim().toUpperCase().replace(/\s+/g, '');
    if (regProfileKind === 'svrec' && !/^[A-Z0-9-]{4,24}$/.test(cleanRoll)) {
      setError('Please enter your SVREC Roll Number (e.g. 22AM1A0542).');
      return;
    }
    if (regProfileKind === 'other_college' && regCollegeName.trim().length < 2) {
      setError('Please enter your College Name.');
      return;
    }
    if (regProfileKind === 'outsider' && regCompany.trim().length < 2) {
      setError('Company / Organization Name is compulsory for outsiders.');
      return;
    }
    setLoading(true);
    try {
      const isAdminChoice = regAccountType === 'admin' && adminSlotAvailable;

      const res = await apiRequest<{ token: string; user: AuthUser; message: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            name: regName.trim(),
            email: regEmail.trim().toLowerCase(),
            password: regPassword,
            role: isAdminChoice ? 'admin' : 'member',
            title: isAdminChoice ? 'Organizer' : 'Community Member',
            domain: isAdminChoice ? 'Organizers' : regDomain,
            profileKind: regProfileKind,
            rollNumber: regProfileKind === 'svrec' ? cleanRoll : undefined,
            collegeName: regProfileKind === 'other_college' ? regCollegeName.trim() : undefined,
            companyName: regProfileKind === 'outsider' ? regCompany.trim() : undefined,
            department:
              regProfileKind === 'outsider'
                ? regCompany.trim()
                : regProfileKind === 'other_college'
                  ? `${regDept || 'Engineering'} (${regCollegeName.trim()})`
                  : regDept || 'SVREC Campus',
            year: regProfileKind === 'outsider' ? 'Outsider' : regYear,
            linkedinUrl: regLinkedin.trim(),
            githubUrl: regGithub.trim(),
          }),
        }
      );
      setAuthToken(res.token);
      setRegName('');
      setRegEmail('');
      setRegPassword('');
      setRegDept('');
      setRegRollNumber('');
      setRegCollegeName('');
      setRegCompany('');
      setRegLinkedin('');
      setRegGithub('');
      setRegProfileKind('svrec');
      onAuthChange(res.user, res.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestResetCode(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (!isValidSvrecEmail(forgotEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        sentViaEmail?: boolean;
        devCode?: string;
        message: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      setForgotCodeSent(true);
      if (res.devCode) {
        setForgotCode(res.devCode);
      }
      setInfoMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPasswordWithCode(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (forgotNewPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        token: string;
        user: AuthUser;
        message: string;
      }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: forgotEmail.trim().toLowerCase(),
          code: forgotCode.trim(),
          newPassword: forgotNewPassword,
        }),
      });
      setAuthToken(res.token);
      setForgotCode('');
      setForgotNewPassword('');
      setForgotCodeSent(false);
      onAuthChange(res.user, res.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; token?: string; message: string }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        }
      );
      if (res.token) {
        setAuthToken(res.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setInfoMessage(res.message);
      onNotify?.(res.message, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setLoading(false);
    }
  }

  const roleSummary = !currentUser
    ? 'Guest Visitor — Public overview & event applications'
    : currentUser.role === 'admin'
      ? 'Admin (Organizer) — Full management across all modules'
      : currentUser.title === 'Community Member'
        ? 'Community Member — Event registration & GDG ON CAMPUS-SVREC updates'
        : `${currentUser.title} — Internal team workspace, tasks & meetings`;

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/70 backdrop-blur-sm p-4 font-ui-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <div className="flex items-center gap-3">
            <BrandMark className="w-11 h-8 shrink-0" />
            <div>
              <h2
                id="auth-modal-title"
                className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]"
              >
                GDG ON CAMPUS-SVREC Account Portal
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                SVR Engineering College, Nandyal · Community &amp; Team Sign In
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md text-slate-500 hover:text-[#141824] dark:text-[#9CA3AF] dark:hover:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors"
            aria-label="Close portal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Active Session Summary (when signed in) */}
          {currentUser && (
            <div className="p-4 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  {currentUser.role === 'admin' ? (
                    <Shield className="w-3.5 h-3.5 text-[#1D5CE5] shrink-0" />
                  ) : currentUser.title === 'Core Member' ? (
                    <UserCheck className="w-3.5 h-3.5 text-[#34A853] shrink-0" />
                  ) : (
                    <Users className="w-3.5 h-3.5 text-[#FABB05] shrink-0" />
                  )}
                  <span className="truncate">{currentUser.name}</span>
                </div>
                <div className="font-mono text-xs text-slate-600 dark:text-[#9CA3AF] truncate">
                  {currentUser.email}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{roleSummary}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTab('change-password');
                    setError('');
                    setInfoMessage('');
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#1D5CE5]" />
                  <span>Password</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {/* Google Account Connect (Firebase + Google Workspace) */}
          <div className="p-3.5 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                {googleUser ? 'Google Account Connected' : 'Connect Google Account (Optional)'}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#9CA3AF] truncate">
                {googleUser
                  ? `${googleUser.email ?? googleUser.displayName} · Ready for Firestore & Workspace`
                  : 'Sign in with any Google / Gmail account or @svrec.ac.in email'}
              </div>
            </div>
            {googleUser ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!currentUser && (
                  <GoogleSignInButton
                    onClick={handleGoogleConnect}
                    disabled={loading}
                    label="Sign in with Google"
                  />
                )}
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    googleSignOut().catch(() => {});
                  }}
                  className="px-3 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] whitespace-nowrap"
                >
                  {currentUser ? 'Disconnect' : 'Switch'}
                </button>
              </div>
            ) : (
              <GoogleSignInButton
                onClick={handleGoogleConnect}
                disabled={loading}
                label="Sign in with Google"
                className="shrink-0"
              />
            )}
          </div>

          {/* Tab Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] rounded-md">
            {(
              [
                { id: 'login' as const, label: 'Sign In' },
                { id: 'register' as const, label: 'Register' },
                ...(currentUser
                  ? [{ id: 'change-password' as const, label: 'Change Password' }]
                  : []),
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setError('');
                  setInfoMessage('');
                }}
                className={`flex-1 py-2 px-2.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                    : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-md bg-[#EA4335]/10 border border-[#EA4335]/30 text-xs text-[#EA4335] space-y-2">
              <div>{error}</div>
              {error.includes('Authorized Domains') && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href="https://console.firebase.google.com/project/valid-grin-9klwk/authentication/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#1D5CE5] text-white text-[11px] font-medium hover:bg-[#174BB8]"
                  >
                    Open Firebase Authorized Domains →
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail('25am1a3134@svrec.ac.in');
                      setForgotCodeSent(false);
                      setError('');
                      setTab('forgot-password');
                    }}
                    className="inline-flex items-center px-2.5 py-1 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-[#141824] dark:text-[#F5F3EB] text-[11px] font-medium"
                  >
                    Set / Reset Password Locally
                  </button>
                </div>
              )}
            </div>
          )}

          {infoMessage && (
            <div className="px-3.5 py-2.5 rounded-md bg-[#34A853]/10 border border-[#34A853]/30 text-xs text-[#1E8E3E] dark:text-[#34A853] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* TAB 1: SIGN IN */}
          {tab === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <EmailReviewField
                  id="login-email"
                  label="Email Address (Gmail or @svrec.ac.in)"
                  value={email}
                  onChange={setEmail}
                  placeholder="name@gmail.com"
                />
                <p className="mt-1.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('register');
                      setError('');
                      setInfoMessage('');
                    }}
                    className="text-[#1D5CE5] hover:underline font-medium"
                  >
                    Create a Community Member account
                  </button>
                  .
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotCodeSent(false);
                      setForgotCode('');
                      setForgotNewPassword('');
                      setError('');
                      setInfoMessage('');
                      setTab('forgot-password');
                    }}
                    className="text-xs font-medium text-[#1D5CE5] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <PasswordToggleInput
                  id="login-password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                <Lock className="w-4 h-4" />
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD */}
          {tab === 'forgot-password' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#1D5CE5]">
                  Reset Forgotten Password
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError('');
                    setInfoMessage('');
                  }}
                  className="text-xs text-[#5C606B] dark:text-[#9CA3AF] hover:underline"
                >
                  ← Back to Sign In
                </button>
              </div>

              {!forgotCodeSent ? (
                <form onSubmit={handleRequestResetCode} className="space-y-4">
                  <EmailReviewField
                    id="forgot-email"
                    label="Registered Email Address"
                    value={forgotEmail}
                    onChange={setForgotEmail}
                    placeholder="name@gmail.com"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                  >
                    {loading ? 'Generating code...' : 'Send Verification Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordWithCode} className="space-y-4">
                  <div>
                    <label
                      htmlFor="forgot-code"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      6-Digit Verification Code
                    </label>
                    <input
                      id="forgot-code"
                      type="text"
                      required
                      value={forgotCode}
                      onChange={(e) => setForgotCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] font-mono text-sm text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="forgot-new-password"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      New Password (min 6 characters)
                    </label>
                    <PasswordToggleInput
                      id="forgot-new-password"
                      value={forgotNewPassword}
                      onChange={setForgotNewPassword}
                      placeholder="Enter new password"
                      autoComplete="new-password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-md bg-[#34A853] hover:bg-[#2B8A44] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                  >
                    {loading ? 'Updating...' : 'Reset Password & Sign In'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: REGISTER */}
          {tab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Kiranmai Reddy"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                />
              </div>

              <EmailReviewField
                id="reg-email"
                label="Email Address (Gmail or @svrec.ac.in)"
                value={regEmail}
                onChange={setRegEmail}
                placeholder="name@gmail.com"
                compact
              />

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Password (min. 6 characters)
                </label>
                <PasswordToggleInput
                  id="reg-password"
                  value={regPassword}
                  onChange={setRegPassword}
                  placeholder="Create a password"
                  minLength={6}
                  compact
                  autoComplete="new-password"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-account-type"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Account Role
                  </label>
                  {adminSlotAvailable ? (
                    <select
                      id="reg-account-type"
                      value={regAccountType}
                      onChange={(e) => {
                        const val = e.target.value as RegistrationAccountType;
                        setRegAccountType(val);
                        if (val === 'admin') setRegDomain('Organizers');
                      }}
                      className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                    >
                      <option value="community">Community Member</option>
                      <option value="admin">Admin (Chapter Organizer · 1 Seat)</option>
                    </select>
                  ) : (
                    <input
                      id="reg-account-type"
                      type="text"
                      readOnly
                      value="Community Member"
                      className="w-full px-3 py-2 text-sm rounded-md bg-slate-100 dark:bg-[#1A1A22] border border-[#DFDCD2] dark:border-[#1E2638] text-slate-700 dark:text-slate-300 cursor-not-allowed"
                    />
                  )}
                </div>
                <div>
                  <label
                    htmlFor="reg-track"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Interest Track
                  </label>
                  <select
                    id="reg-track"
                    value={regAccountType === 'admin' ? 'Organizers' : regDomain}
                    disabled={regAccountType === 'admin'}
                    onChange={(e) => setRegDomain(e.target.value as Domain)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] disabled:opacity-60 focus:outline-none focus:border-[#1D5CE5]"
                  >
                    <option value="Technical">Technical</option>
                    <option value="Organizers">Organising</option>
                    <option value="Social Media">Media</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Who are you?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegProfileKind('svrec')}
                    className={`py-2 px-2.5 rounded-md border text-xs font-medium transition-colors ${
                      regProfileKind === 'svrec'
                        ? 'bg-[#1D5CE5] border-[#1D5CE5] text-white'
                        : 'bg-[#F5F3EB] dark:bg-[#0B101B] border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]'
                    }`}
                  >
                    SVREC Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegProfileKind('other_college')}
                    className={`py-2 px-2.5 rounded-md border text-xs font-medium transition-colors ${
                      regProfileKind === 'other_college'
                        ? 'bg-[#1D5CE5] border-[#1D5CE5] text-white'
                        : 'bg-[#F5F3EB] dark:bg-[#0B101B] border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]'
                    }`}
                  >
                    Other College
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegProfileKind('outsider')}
                    className={`py-2 px-2.5 rounded-md border text-xs font-medium transition-colors ${
                      regProfileKind === 'outsider'
                        ? 'bg-[#1D5CE5] border-[#1D5CE5] text-white'
                        : 'bg-[#F5F3EB] dark:bg-[#0B101B] border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]'
                    }`}
                  >
                    Outsider
                  </button>
                </div>
              </div>

              {regProfileKind === 'outsider' ? (
                <div>
                  <label
                    htmlFor="reg-company"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Company / Organization Name *
                  </label>
                  <input
                    id="reg-company"
                    type="text"
                    required
                    minLength={2}
                    value={regCompany}
                    onChange={(e) => setRegCompany(e.target.value)}
                    placeholder="Enter your company or organization name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {regProfileKind === 'svrec' ? (
                    <div>
                      <label
                        htmlFor="reg-roll"
                        className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        SVREC Roll Number *
                      </label>
                      <input
                        id="reg-roll"
                        type="text"
                        required
                        value={regRollNumber}
                        onChange={(e) => setRegRollNumber(e.target.value.toUpperCase())}
                        placeholder="e.g. 22AM1A0542"
                        className="w-full px-3.5 py-2 text-sm font-mono uppercase rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="reg-college-name"
                        className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        College Name *
                      </label>
                      <input
                        id="reg-college-name"
                        type="text"
                        required
                        minLength={2}
                        value={regCollegeName}
                        onChange={(e) => setRegCollegeName(e.target.value)}
                        placeholder="Enter your college / university name"
                        className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="reg-program"
                        className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Academic Program
                      </label>
                      <select
                        id="reg-program"
                        required
                        value={regDept}
                        onChange={(e) => setRegDept(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                      >
                        <option value="">Select Academic Program</option>
                        {ACADEMIC_PROGRAMS.map((prog) => (
                          <option key={prog} value={prog}>
                            {prog}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="reg-year"
                        className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Academic Year
                      </label>
                      <select
                        id="reg-year"
                        value={regYear}
                        onChange={(e) => setRegYear(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                      >
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="4th Year">4th Year</option>
                        <option value="Passed Out">Passed Out</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-linkedin"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    LinkedIn URL (Optional)
                  </label>
                  <input
                    id="reg-linkedin"
                    type="url"
                    value={regLinkedin}
                    onChange={(e) => setRegLinkedin(e.target.value)}
                    placeholder="https://linkedin.com/in/username"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-github"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    GitHub URL (Optional)
                  </label>
                  <input
                    id="reg-github"
                    type="url"
                    value={regGithub}
                    onChange={(e) => setRegGithub(e.target.value)}
                    placeholder="https://github.com/username"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                  />
                </div>
              </div>

              <div className="px-3.5 py-2.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-start gap-2 text-xs text-slate-600 dark:text-[#9CA3AF]">
                <ShieldCheck className="w-4 h-4 text-[#1D5CE5] shrink-0 mt-0.5" />
                <span>
                  {regAccountType === 'admin'
                    ? 'Admin seat (1 max): Grants full chapter management privileges across Admin Control, Events, and Team Directory.'
                    : 'Public accounts join as Community Member to RSVP for events. Verified Core Team & Associate Team roles are assigned exclusively by Chapter Organizers.'}
                </span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{loading ? 'Creating account...' : 'Register & Sign In'}</span>
              </button>
            </form>
          )}

          {/* TAB 3: CHANGE PASSWORD (SIGNED-IN USERS) */}
          {tab === 'change-password' && currentUser && (
            <form onSubmit={handleChangePasswordSubmit} className="space-y-3.5">
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                Update the password for <span className="font-mono font-medium">{currentUser.email}</span>.
                All other active sessions on other devices will be signed out automatically.
              </p>

              <div>
                <label
                  htmlFor="change-current-pw"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Current Password
                </label>
                <PasswordToggleInput
                  id="change-current-pw"
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  placeholder="Enter your current password"
                  compact
                  autoComplete="current-password"
                />
              </div>

              <div>
                <label
                  htmlFor="change-new-pw"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  New Password (min. 6 characters)
                </label>
                <PasswordToggleInput
                  id="change-new-pw"
                  value={newPassword}
                  onChange={setNewPassword}
                  placeholder="Enter your new password"
                  minLength={6}
                  compact
                  autoComplete="new-password"
                />
              </div>

              <div>
                <label
                  htmlFor="change-confirm-pw"
                  className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Confirm New Password
                </label>
                <PasswordToggleInput
                  id="change-confirm-pw"
                  value={confirmNewPassword}
                  onChange={setConfirmNewPassword}
                  placeholder="Re-enter your new password"
                  minLength={6}
                  compact
                  autoComplete="new-password"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                <span>{loading ? 'Updating Password...' : 'Update Password'}</span>
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}
