import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, GraduationCap, Moon, Sun, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Button, Input, Label, Select } from '../ui/Primitives';

export function StudentRegisterPage({
  googleCompletion = false,
  onNavigate,
}: {
  googleCompletion?: boolean;
  onNavigate: (path: string) => void;
}) {
  const {
    firebaseUser,
    registerStudent,
    completeGoogleStudentRegistration,
    signInWithGoogle,
    logout,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [fullName, setFullName] = useState(googleCompletion ? firebaseUser?.displayName || '' : '');
  const [email, setEmail] = useState(googleCompletion ? firebaseUser?.email || '' : '');
  const [mobileNumber, setMobileNumber] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [courseName, setCourseName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [semester, setSemester] = useState('Semester 1');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!googleCompletion) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Password and Confirm Password do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (googleCompletion) {
        await completeGoogleStudentRegistration({
          fullName,
          mobileNumber,
          registerNumber,
          collegeName,
          departmentName,
          courseName,
          academicYear,
          semester,
        });
        toast.success('Student profile completed.');
      } else {
        await registerStudent({
          fullName,
          email,
          mobileNumber,
          registerNumber,
          collegeName,
          departmentName,
          courseName,
          academicYear,
          semester,
          password,
        });
        toast.success('Student account created. Verification email sent.');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setError('An account with this email already exists. Please sign in instead.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/password registration is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password). You can use Sign Up with Google right now.'
        );
      } else if (code === 'auth/weak-password') {
        setError('Please choose a stronger password (at least 6 characters).');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to complete student registration.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle(true);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user') {
        setError(err instanceof Error ? err.message : 'Google sign-up failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-6 border-b border-slate-200/80 bg-white/85 px-6 py-3.5 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B1120]/85 lg:px-10">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Scholaris AI
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {googleCompletion ? (
            <Button variant="outline" size="sm" onClick={() => void logout().then(() => onNavigate('/login'))}>
              Cancel &amp; Sign out
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => onNavigate('/login')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign in
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-[#111827] lg:p-10">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {googleCompletion ? 'Complete Student Registration' : 'Student Registration'}
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {googleCompletion
                  ? 'Finish your academic details to activate your Student account. Staff and Admin accounts cannot be self-registered.'
                  : 'Create your Student account. Public self-registration is exclusively for Students.'}
              </p>
            </div>
          </div>

          {googleCompletion && (
            <div className="mt-5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Signed in with Google as {firebaseUser?.email}.</span>
            </div>
          )}

          {error && (
            <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="reg-name">Full Name</Label>
                <Input
                  id="reg-name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-email">Email Address</Label>
                <Input
                  id="reg-email"
                  type="email"
                  placeholder="student@college.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={googleCompletion}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-mobile">Mobile Number</Label>
                <Input
                  id="reg-mobile"
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-regno">Student Register Number</Label>
                <Input
                  id="reg-regno"
                  placeholder="e.g., 21CS001"
                  value={registerNumber}
                  onChange={(e) => setRegisterNumber(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="reg-college">College Name</Label>
                <Input
                  id="reg-college"
                  placeholder="Enter your college / institution name"
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-dept">Department</Label>
                <Input
                  id="reg-dept"
                  placeholder="e.g., Computer Science"
                  value={departmentName}
                  onChange={(e) => setDepartmentName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-course">Course</Label>
                <Input
                  id="reg-course"
                  placeholder="e.g., B.E. Computer Science"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-year">Academic Year</Label>
                <Input
                  id="reg-year"
                  placeholder="2026-2027"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="reg-sem">Semester</Label>
                <Select
                  id="reg-sem"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  required
                >
                  {Array.from({ length: 8 }).map((_, i) => (
                    <option key={i} value={`Semester ${i + 1}`}>
                      Semester {i + 1}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {!googleCompletion && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="reg-pass">Password</Label>
                  <div className="relative">
                    <Input
                      id="reg-pass"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Minimum 6 characters"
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
                <div>
                  <Label htmlFor="reg-confirm">Confirm Password</Label>
                  <Input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting
                ? 'Creating account...'
                : googleCompletion
                  ? 'Complete Student Registration'
                  : 'Create Student Account'}
            </Button>

            {!googleCompletion && (
              <>
                <div className="relative my-4 flex items-center">
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                  <span className="px-3 text-xs text-slate-400">or</span>
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={submitting}
                  onClick={() => void handleGoogleSignUp()}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                  </svg>
                  Sign Up with Google
                </Button>

                <p className="text-center text-xs text-slate-600 dark:text-slate-400">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="font-medium text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                  >
                    Sign in here
                  </button>
                </p>
              </>
            )}
          </form>

          <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Students can register directly. Staff accounts are securely created by the administrator. All users access their dedicated dashboards through a single common login page.
          </p>
        </div>
      </main>
    </div>
  );
}
