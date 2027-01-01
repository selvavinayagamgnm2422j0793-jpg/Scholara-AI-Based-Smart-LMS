import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  BarChart3,
  Eye,
  EyeOff,
  GraduationCap,
  MailCheck,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Button, Input, Label } from '../ui/Primitives';

const HERO_IMG = '/src/assets/images/hero_university_campus_1798802938669.jpg';
const STUDY_IMG = '/src/assets/images/login_academic_study_1798802936988.jpg';

export function LoginPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const {
    signInWithGoogle,
    signInWithEmail,
    resetPassword,
    resendVerificationEmail,
    checkEmailVerified,
    status,
    errorMessage,
    logout,
    firebaseUser,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email, password, rememberMe);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setLocalError(
          'Email/password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In in the meantime.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setLocalError('Invalid email or password. Use Forgot Password if you need to reset your credentials.');
      } else if (code === 'auth/too-many-requests') {
        setLocalError('Too many attempts. Please wait a moment and try again.');
      } else {
        setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle(rememberMe);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user') {
        setLocalError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSent(false);
    if (!email.trim()) {
      setLocalError('Enter your registered email address.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword(email);
      setResetSent(true);
      toast.success('Password reset email sent.');
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setSubmitting(true);
    try {
      const verified = await checkEmailVerified();
      if (verified) {
        toast.success('Email verified. Redirecting to your dashboard.');
      } else {
        toast.error('Your email is not verified yet. Please click the link sent to your inbox.');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/too-many-requests') {
        toast.error('Too many verification checks. Please wait a moment and try again.');
      } else if (code === 'auth/network-request-failed') {
        toast.error('Network error while checking verification status. Please check your connection.');
      } else if (code === 'auth/user-token-expired') {
        toast.error('Your session expired. Please sign in again to continue.');
      } else {
        toast.error(err instanceof Error ? err.message : 'Unable to check verification status right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Email verification gate before accessing Student dashboard
  if (status === 'needs_verification') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex flex-col">
        <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white/90 px-6 py-4 backdrop-blur-md dark:border-slate-800 dark:bg-[#0B1120]/90">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Scholaris AI
          </span>
          <Button variant="outline" size="sm" onClick={() => void logout().then(() => onNavigate('/login'))}>
            Sign out
          </Button>
        </header>
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-[#111827]">
            <MailCheck className="h-9 w-9 text-indigo-600 dark:text-indigo-400" />
            <h1 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-slate-50">
              Verify your email address
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              We sent a verification link to <strong>{firebaseUser?.email}</strong>. Please open your inbox and verify your email before accessing your dashboard.
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Button disabled={submitting} onClick={() => void handleCheckVerification()}>
                {submitting ? 'Checking...' : 'I have verified — continue'}
              </Button>
              <Button
                variant="outline"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    const alreadyVerified = await checkEmailVerified();
                    if (alreadyVerified) {
                      toast.success('Your email is already verified. Redirecting to your dashboard.');
                      return;
                    }
                    await resendVerificationEmail();
                    toast.success('Verification email resent.');
                  } catch (err: unknown) {
                    const code = (err as { code?: string })?.code || '';
                    if (code === 'auth/too-many-requests') {
                      toast.error('Please wait a minute before requesting another verification email.');
                    } else {
                      toast.error(err instanceof Error ? err.message : 'Unable to resend email.');
                    }
                  } finally {
                    setSubmitting(false);
                  }
                }}
              >
                Resend verification email
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Unauthorized or deactivated state after successful Firebase sign-in
  if (status === 'unauthorized' || status === 'inactive') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex flex-col">
        <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white/90 px-6 py-4 backdrop-blur-md dark:border-slate-800 dark:bg-[#0B1120]/90">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Scholaris AI
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Button variant="outline" size="sm" onClick={() => void logout().then(() => onNavigate('/login'))}>
              Sign out
            </Button>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-[#111827]">
            <ShieldCheck className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
            <h1 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-slate-50">
              {status === 'inactive' ? 'Account Deactivated' : 'Access Denied'}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {status === 'inactive'
                ? 'Your account has been deactivated by your institution administrator. Please contact your college office to restore access.'
                : `The account ${firebaseUser?.email || ''} does not have an authorized role assigned. Please contact your administrator or register as a Student.`}
            </p>
            {errorMessage && (
              <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {errorMessage}
              </p>
            )}
            <div className="mt-6 flex items-center gap-3">
              <Button onClick={() => void logout().then(() => onNavigate('/login'))}>
                Return to sign in
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Clean 3-zone top bar with Sign In + Student Registration */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200/80 bg-white/85 px-6 py-3.5 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B1120]/85 lg:px-10">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Scholaris AI
        </button>
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a href="#portals" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
            Portals
          </a>
          <a href="#capabilities" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
            Academic Suite
          </a>
          <a href="#intelligence" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
            AI Tools
          </a>
          <a href="#security" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
            Security
          </a>
        </nav>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Button variant="outline" size="sm" onClick={() => onNavigate('/register')}>
            Student Registration
          </Button>
          <a
            href="#signin"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/login');
              document.getElementById('signin')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="inline-flex h-8 items-center rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            Sign in
          </a>
        </div>
      </header>

      {/* Main split: Hero + Single Common Login */}
      <main id="top" className="mx-auto max-w-7xl px-6 py-10 lg:px-10 lg:py-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Institutional Learning Management Platform
              </p>
              <h1
                className="mt-3 font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white lg:text-5xl"
                style={{ textWrap: 'balance' }}
              >
                One unified academic portal for colleges, staff, and students.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Students can register directly. Staff accounts are securely created by the administrator. All users access their dedicated dashboards through a single common login page.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#signin"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
                >
                  Sign in <ArrowRight className="h-4 w-4" />
                </a>
                <Button variant="outline" onClick={() => onNavigate('/register')}>
                  Student Registration
                </Button>
              </div>
            </div>

            <motion.div
              className="perspective-1200 mt-8"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.div
                whileHover={{ rotateX: 2, rotateY: -2, scale: 1.01 }}
                transition={{ duration: 0.25 }}
                className="preserve-3d relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm dark:border-slate-800"
              >
                <img
                  src={HERO_IMG}
                  alt="Modern university atrium with collaborative student tables"
                  referrerPolicy="no-referrer"
                  className="aspect-[16/9] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <p className="text-xs text-slate-200">
                    Role-based portals · Real-time Firestore · English &amp; Tamil AI support
                  </p>
                </div>
              </motion.div>
            </motion.div>
          </div>

          {/* Right single common login card (no role dropdown, no demo creds) */}
          <div id="signin" className="lg:col-span-5 flex items-stretch">
            <div className="flex w-full flex-col justify-center rounded-2xl border border-slate-200 bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-[#111827] lg:p-9">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {mode === 'login' ? 'Sign in to Scholaris AI' : 'Reset your password'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {mode === 'login'
                      ? 'Common login for Admin, Staff, and Students'
                      : 'Receive a secure reset link via email'}
                  </p>
                </div>
              </div>

              {(localError || errorMessage) && (
                <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {localError || errorMessage}
                </div>
              )}

              {resetSent && mode === 'forgot' && (
                <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  Password reset instructions have been sent to your email address.
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleEmailLogin} className="mt-6 space-y-4">
                  <div>
                    <Label htmlFor="login-email">Email Address</Label>
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <Label htmlFor="login-password" className="mb-0">Password</Label>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setLocalError(null);
                          setResetSent(false);
                        }}
                        className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 accent-indigo-600"
                    />
                    <span>Remember me on this device</span>
                  </label>

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Sign in'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>

                  <div className="relative my-5 flex items-center">
                    <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                    <span className="px-3 text-xs text-slate-400">or</span>
                    <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={submitting}
                    onClick={() => void handleGoogleLogin()}
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                    </svg>
                    Sign In with Google
                  </Button>

                  <p className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
                    New Student?{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('/register')}
                      className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                    >
                      Register Here
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handlePasswordReset} className="mt-6 space-y-4">
                  <div>
                    <Label htmlFor="reset-email">Registered email</Label>
                    <Input
                      id="reset-email"
                      type="email"
                      placeholder="name@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Sending link...' : 'Send reset link'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLocalError(null);
                      setResetSent(false);
                    }}
                    className="w-full text-center text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    Back to sign in
                  </button>
                </form>
              )}

              <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 leading-relaxed">
                Students can register directly. Staff accounts are securely created by the administrator. All users access their dedicated dashboards through a single common login page.
              </p>
            </div>
          </div>
        </div>

        {/* Full-width Portals overview */}
        <section id="portals" className="mt-20 border-t border-slate-200 pt-14 dark:border-slate-800">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dedicated portals for every institutional role
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Users are redirected automatically to their authorized workspace after authentication and session refresh.
          </p>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">01 · Administration</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">Admin Dashboard</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Create Staff accounts, manage students, departments, courses, subjects, semesters, timetables, audit logs, and analytics exports.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium text-violet-600 dark:text-violet-400">02 · Instruction</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">Staff Dashboard</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Publish materials, mark daily or QR attendance, run timed MCQ and descriptive exams, evaluate submissions with AI draft review, and host Google Meet sessions.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">03 · Learning</p>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">Student Dashboard</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Access materials, track subject-wise attendance, submit coursework, take online exams, download certificates, and learn with English &amp; Tamil AI study tools.
              </p>
            </div>
          </div>
        </section>

        {/* Academic suite + architectural editorial split */}
        <section id="capabilities" className="mt-20 grid grid-cols-1 gap-10 border-t border-slate-200 pt-14 dark:border-slate-800 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
              <img
                src={STUDY_IMG}
                alt="University library reading hall with architectural glass windows"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] lg:aspect-[3/4] w-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-7 space-y-8">
            <div id="intelligence">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Built for daily college operations and bilingual AI learning
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Every workflow writes directly to secured Firestore collections with role-verified rules. Gemini requests run exclusively through our authenticated backend API.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">Online Examinations</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Timed sessions with randomized questions, auto-graded MCQs and True/False, and manual grading for descriptive answers.
                </p>
              </div>
              <div>
                <BarChart3 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">Attendance &amp; QR Check-in</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Daily subject-wise marking, leave status, low-attendance threshold alerts, correction notes, and CSV/Excel/PDF exports.
                </p>
              </div>
              <div>
                <MessageSquare className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">English &amp; Tamil AI Suite</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Study and teaching assistants, notes generator, quiz builder, study planner, performance analysis, and career guidance.
                </p>
              </div>
              <div id="security">
                <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">Institutional Security</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Admin-controlled Staff provisioning, email-verified student access, immutable audit logs, and strict record privacy.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-16 border-t border-slate-200 bg-white px-6 py-6 dark:border-slate-800 dark:bg-[#0B1120] lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span>Scholaris AI — Smart Learning Management System</span>
          <span>Authorized institutional access only</span>
        </div>
      </footer>
    </div>
  );
}
