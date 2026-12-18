import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Trees,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import { PublicConfig, User } from '../types';
import { useToast } from './ToastContext';
import loginForestImg from '../assets/images/login_forest_mist_1797574508290.jpg';
import registerNurseryImg from '../assets/images/register_saplings_nursery_1797574511148.jpg';

const REMEMBER_EMAIL_KEY = 'gt360_remembered_email';

interface AuthViewsProps {
  config: PublicConfig | null;
  onAuthSuccess: (user: User, token: string) => Promise<void>;
}

export function AuthViews({ config, onAuthSuccess }: AuthViewsProps) {
  const toast = useToast();
  const initialBootstrap = Boolean(config && !config.adminClaimed);
  const [mode, setMode] = useState<'login' | 'register' | 'create-admin'>(
    initialBootstrap ? 'create-admin' : 'login'
  );
  const [userChoseMode, setUserChoseMode] = useState(false);

  // Login fields
  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return false;
    }
  });
  const [email, setEmail] = useState<string>(() => {
    try {
      return window.localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration / Create Admin fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [passcode, setPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Forgot Password Modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    if (!userChoseMode && config && !config.adminClaimed) {
      setMode('create-admin');
    }
  }, [config, userChoseMode]);

  const switchMode = (next: 'login' | 'register' | 'create-admin') => {
    setUserChoseMode(true);
    setMode(next);
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode !== 'login') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'create-admin') {
        const res = await api.post<{ user: User; token: string }>('/api/auth/create-admin', {
          name: name.trim(),
          email: trimmedEmail,
          password,
          phone: phone.trim(),
          organization: organization.trim(),
          passcode,
        });
        setAuthToken(res.token);
        toast.success(`Admin account ready for ${res.user.name}.`, 'Signed in as Admin');
        await onAuthSuccess(res.user, res.token);
      } else if (mode === 'register') {
        const res = await api.post<{ user: User; token: string }>('/api/auth/register', {
          name: name.trim(),
          email: trimmedEmail,
          password,
          phone: phone.trim(),
          organization: organization.trim(),
        });
        setAuthToken(res.token);
        setSuccessMsg('Volunteer account created successfully. Entering your workspace...');
        toast.success('Volunteer account created!', 'Welcome to GreenTrack 360');
        await onAuthSuccess(res.user, res.token);
      } else {
        const res = await api.post<{ user: User; token: string }>('/api/auth/login', {
          email: trimmedEmail,
          password,
        });
        try {
          if (rememberMe) {
            window.localStorage.setItem(REMEMBER_EMAIL_KEY, trimmedEmail);
          } else {
            window.localStorage.removeItem(REMEMBER_EMAIL_KEY);
          }
        } catch {
          // ignore storage errors
        }
        setAuthToken(res.token);
        toast.success(`Welcome back, ${res.user.name}.`, 'Signed in');
        await onAuthSuccess(res.user, res.token);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotMessage(null);
    const trimmed = forgotEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setForgotError('Enter a valid email address.');
      return;
    }
    setForgotSubmitting(true);
    try {
      const res = await api.post<{ message: string }>('/api/auth/forgot-password', { email: trimmed });
      setForgotMessage(
        res.message || 'Recovery guidance submitted. Please check your registered contact or administrator.'
      );
      toast.info('Password recovery request logged.');
    } catch (err) {
      setForgotError((err as Error).message);
    } finally {
      setForgotSubmitting(false);
    }
  };

  const bgImage = mode === 'login' ? loginForestImg : registerNurseryImg;

  return (
    <div className="relative min-h-[calc(100vh-58px)] w-full overflow-hidden flex items-center justify-center px-4 py-10 sm:py-14 bg-gradient-to-br from-[#062413] via-[#14532d] to-[#054d38]">
      {/* Full-bleed Nature Background */}
      <img
        src={bgImage}
        alt={mode === 'login' ? 'Sunlight filtering through misty forest canopy' : 'Saplings in an environmental nursery'}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover scale-[1.02] transition-opacity duration-500"
      />
      {/* Transparent Emerald-Forest Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#072614]/84 via-[#14532d]/68 to-[#059669]/56" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_24%_32%,rgba(167,243,208,0.16),transparent_48%),radial-gradient(circle_at_78%_72%,rgba(5,150,105,0.2),transparent_52%)]"
      />

      {/* Subtle Floating Leaves */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <Leaf
          className="animate-leaf-float absolute top-[14%] left-[8%] h-7 w-7 text-emerald-200/35"
          style={{ animationDelay: '0s' }}
        />
        <Leaf
          className="animate-leaf-float absolute top-[24%] right-[12%] h-9 w-9 text-emerald-300/25"
          style={{ animationDelay: '2.2s' }}
        />
        <Leaf
          className="animate-leaf-float absolute bottom-[18%] left-[16%] h-6 w-6 text-emerald-100/30"
          style={{ animationDelay: '4.1s' }}
        />
        <Leaf
          className="animate-leaf-float absolute bottom-[20%] right-[14%] h-8 w-8 text-emerald-200/30"
          style={{ animationDelay: '1.5s' }}
        />
      </div>

      {/* Main Auth Grid */}
      <div className="relative z-10 w-full max-w-5xl grid items-center gap-8 lg:grid-cols-12">
        {/* Left Brand Story Panel */}
        <div className="hidden lg:flex lg:col-span-6 flex-col justify-between text-white space-y-6 pr-4">
          <div className="inline-flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 shadow-sm">
              <Trees className="h-6 w-6 text-emerald-200" />
            </span>
            <div>
              <div className="font-display text-2xl font-extrabold tracking-tight">GreenTrack 360</div>
              <div className="text-xs text-emerald-200/90">Smart Plantation &amp; Carbon Monitoring</div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-balance">
              Growing a Greener Tomorrow, One Tree at a Time.
            </h2>
            <p className="text-sm text-emerald-100/85 leading-relaxed max-w-md">
              Coordinate field plantation drives, tag every sapling with GPS coordinates and QR passports, track survival updates, and measure species-verified carbon offsets in real time.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5 max-w-md">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 shadow-sm transition-all duration-200 hover:bg-white/15 hover:border-white/35">
              <div className="text-xs font-semibold text-emerald-200">GPS &amp; QR Tree Passports</div>
              <div className="mt-1 text-xs text-emerald-50/85 leading-relaxed">
                Unique Tree IDs with chronological monitoring photos and survival verification.
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 shadow-sm transition-all duration-200 hover:bg-white/15 hover:border-white/35">
              <div className="text-xs font-semibold text-emerald-200">Live CO₂ Offset Engine</div>
              <div className="mt-1 text-xs text-emerald-50/85 leading-relaxed">
                Transparent annual sequestration computed strictly from verified living trees.
              </div>
            </div>
          </div>
        </div>

        {/* Right Glassmorphism Form Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto">
          <div className="gt-glass rounded-3xl p-6 sm:p-8 text-[var(--tx)] animate-fade-up ring-1 ring-white/25">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-2.5 lg:hidden">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#14532d] to-[#059669] text-white">
                  <Trees className="h-5 w-5" />
                </span>
                <span className="font-display font-extrabold text-[var(--g9)]">GreenTrack 360</span>
              </div>
              <div className="w-full flex items-center gap-1 rounded-xl bg-[var(--bg)] p-1 border border-[var(--bd)] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer whitespace-nowrap ${
                    mode === 'login' ? 'bg-[var(--g7)] text-white shadow-xs' : 'text-[var(--mu)] hover:text-[var(--tx)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer whitespace-nowrap ${
                    mode === 'register' ? 'bg-[var(--g7)] text-white shadow-xs' : 'text-[var(--mu)] hover:text-[var(--tx)]'
                  }`}
                >
                  Create Volunteer
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('create-admin')}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer whitespace-nowrap ${
                    mode === 'create-admin' ? 'bg-[#14532d] text-white shadow-xs' : 'text-[var(--mu)] hover:text-[var(--tx)]'
                  }`}
                >
                  Create Admin
                </button>
              </div>
            </div>

            <div className="mb-6">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--g9)] tracking-tight">
                {mode === 'create-admin'
                  ? 'Create Admin Account'
                  : mode === 'register'
                  ? 'Create Volunteer Account'
                  : 'Sign In to GreenTrack 360'}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--mu)]">
                {mode === 'create-admin'
                  ? 'Create an Administrator account to manage plantation drives, volunteers, and tree monitoring.'
                  : mode === 'register'
                  ? 'Register as a volunteer to join plantation drives, plant trees, upload photos, and log tree health.'
                  : 'Sign in with your Admin or Volunteer credentials.'}
              </p>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50/90 dark:bg-red-950/40 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {(mode === 'register' || mode === 'create-admin') && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative group">
                    <UserIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 pl-9 pr-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                  Email Address
                </label>
                <div className="relative group">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@organization.org"
                    className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                  {mode === 'login' ? 'Password' : 'Password (min 6 characters)'}
                </label>
                <div className="relative group">
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'login' ? undefined : 6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 pl-9 pr-10 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-3 text-[var(--mu)] hover:text-[var(--tx)] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {(mode === 'register' || mode === 'create-admin') && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="auth-phone" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                      Phone (Optional)
                    </label>
                    <div className="relative group">
                      <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                      <input
                        id="auth-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 pl-9 pr-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="auth-org" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                      Organization
                    </label>
                    <input
                      id="auth-org"
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder={mode === 'create-admin' ? 'GreenTrack 360 HQ' : 'Eco Club'}
                      className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              {mode === 'create-admin' && config?.bootstrapRequired && (
                <div>
                  <label htmlFor="auth-passcode" className="block text-xs font-semibold text-[var(--tx)] mb-1.5">
                    Admin Setup Passcode
                  </label>
                  <div className="relative group">
                    <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                    <input
                      id="auth-passcode"
                      type="password"
                      required
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Enter admin setup passcode"
                      className="w-full rounded-xl border border-[var(--bd)] bg-[var(--card)]/95 pl-9 pr-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              {mode === 'login' && (
                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-[var(--mu)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[var(--bd)] accent-[#059669]"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotMessage(null);
                      setForgotError(null);
                      setForgotOpen(true);
                    }}
                    className="font-semibold text-[var(--g7)] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {mode === 'register' && (
                <div className="flex items-center gap-2 rounded-xl bg-[var(--g1)]/70 border border-[var(--bd)] px-3 py-2 text-[11px] text-[var(--g9)]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--g7)]" />
                  <span>Volunteer registration creates a Community Volunteer account for joining drives and monitoring trees.</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="gt-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    {mode === 'create-admin'
                      ? 'Create Admin Account'
                      : mode === 'register'
                      ? 'Create Volunteer Account'
                      : 'Sign In'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[var(--bd)] text-center text-xs text-[var(--mu)]">
              {mode === 'login' ? (
                <>
                  New to GreenTrack 360?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[var(--g7)] hover:underline cursor-pointer"
                  >
                    Create Volunteer
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[var(--g7)] hover:underline cursor-pointer"
                  >
                    Sign In here
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleForgotSubmit}
            className="animate-fade-up w-full max-w-md rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--g9)]">Password Recovery</h3>
                <p className="mt-1 text-xs text-[var(--mu)]">
                  Enter your registered email address to request account password recovery assistance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg border border-[var(--bd)] p-1 text-[var(--mu)] hover:text-[var(--tx)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {forgotError && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {forgotError}
              </div>
            )}
            {forgotMessage && (
              <div className="rounded-lg border border-emerald-300 bg-[var(--g1)] px-3 py-2 text-xs text-[var(--g9)]">
                {forgotMessage}
              </div>
            )}

            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-[var(--tx)] mb-1">
                Registered Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2.5 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={forgotSubmitting}
                className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {forgotSubmitting ? 'Submitting...' : 'Request Recovery'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
