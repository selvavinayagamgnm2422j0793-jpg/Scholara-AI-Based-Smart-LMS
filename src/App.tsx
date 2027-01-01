import { useState, useEffect, useCallback } from 'react';
import { Toaster, toast } from 'sonner';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LoginPage } from './components/auth/LoginPage';
import { StudentRegisterPage } from './components/auth/StudentRegisterPage';
import { AdminPortal } from './components/portals/AdminPortal';
import { FacultyPortal } from './components/portals/FacultyPortal';
import { StudentPortal } from './components/portals/StudentPortal';
import type { UserRole } from './types/lms';

function dashboardPathForRole(role: UserRole): string {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'staff' || role === 'faculty') return '/staff/dashboard';
  return '/student/dashboard';
}

function PortalRouter() {
  const { status, profile } = useAuth();
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const navigate = useCallback((to: string, replace = false) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== to) {
      if (replace) {
        window.history.replaceState({}, '', to);
      } else {
        window.history.pushState({}, '', to);
      }
    }
    setPathname(to);
  }, []);

  // Listen to browser Back / Forward buttons
  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Enforce automatic role-based redirection and URL protection
  useEffect(() => {
    if (status === 'loading') return;

    const isProtectedRoute =
      pathname.startsWith('/admin') ||
      pathname.startsWith('/staff') ||
      pathname.startsWith('/student');

    if (status === 'unauthenticated') {
      if (isProtectedRoute) {
        toast.error('Please sign in to access that dashboard.');
        navigate('/login', true);
      }
      return;
    }

    if (status === 'needs_student_profile') {
      if (pathname !== '/register') {
        navigate('/register', true);
      }
      return;
    }

    if (status === 'authorized' && profile) {
      const target = dashboardPathForRole(profile.role);

      // If user visits /, /login, or /register while already signed in, send to their role dashboard
      if (pathname === '/' || pathname === '/login' || pathname === '/register') {
        navigate(target, true);
        return;
      }

      // Block manual URL access to another role's dashboard
      if (pathname.startsWith('/admin') && profile.role !== 'admin') {
        toast.error('Access denied: Admin dashboard is restricted.');
        navigate(target, true);
        return;
      }
      if (pathname.startsWith('/staff') && profile.role !== 'staff' && profile.role !== 'faculty') {
        toast.error('Access denied: Staff dashboard is restricted.');
        navigate(target, true);
        return;
      }
      if (pathname.startsWith('/student') && profile.role !== 'student') {
        toast.error('Access denied: Redirecting to your assigned dashboard.');
        navigate(target, true);
        return;
      }
    }
  }, [status, profile, pathname, navigate]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
            Verifying session...
          </p>
        </div>
      </div>
    );
  }

  // New Google user completing Student registration
  if (status === 'needs_student_profile') {
    return <StudentRegisterPage googleCompletion onNavigate={navigate} />;
  }

  // Unauthenticated, email-verification pending, unauthorized, or inactive states
  if (status !== 'authorized' || !profile) {
    if (status === 'unauthenticated' && pathname === '/register') {
      return <StudentRegisterPage onNavigate={navigate} />;
    }
    return <LoginPage onNavigate={navigate} />;
  }

  // Authorized role-matched dashboard
  if (profile.role === 'admin') {
    return <AdminPortal />;
  }
  if (profile.role === 'staff' || profile.role === 'faculty') {
    return <FacultyPortal />;
  }
  return <StudentPortal />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <PortalRouter />
          <Toaster position="top-right" richColors closeButton />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
