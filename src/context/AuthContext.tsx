import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  reload,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  addDoc,
  collection,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import type { UserProfile } from '../types/lms';

export type AuthGateStatus =
  | 'loading'
  | 'unauthenticated'
  | 'authorized'
  | 'needs_verification'
  | 'needs_student_profile'
  | 'unauthorized'
  | 'inactive';

export interface StudentRegistrationInput {
  fullName: string;
  email: string;
  mobileNumber: string;
  registerNumber: string;
  collegeName: string;
  departmentName: string;
  courseName: string;
  academicYear: string;
  semester: string;
  password?: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  status: AuthGateStatus;
  errorMessage: string | null;
  signInWithGoogle: (rememberMe?: boolean) => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  registerStudent: (data: StudentRegistrationInput) => Promise<void>;
  completeGoogleStudentRegistration: (data: Omit<StudentRegistrationInput, 'email' | 'password'>) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  checkEmailVerified: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  logAudit: (action: string, target?: string, details?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [status, setStatus] = useState<AuthGateStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resolveProfile = useCallback(async (user: User) => {
    setErrorMessage(null);
    const email = (user.email || '').trim();
    const emailLower = email.toLowerCase();
    const isBootAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;

    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);

      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (data.status === 'inactive' && !isBootAdmin) {
          setProfile(data);
          setStatus('inactive');
          return;
        }
        // Require email verification for students and non-bootstrapped accounts
        if (!user.emailVerified && !isBootAdmin) {
          setProfile(data);
          setStatus('needs_verification');
          return;
        }
        setProfile(data);
        setStatus('authorized');
        return;
      }

      // First-time sign-in: bootstrapped admin auto-provision
      if (isBootAdmin) {
        const newAdmin: UserProfile = {
          uid: user.uid,
          email,
          displayName: user.displayName || 'Institution Administrator',
          role: 'admin',
          status: 'active',
          preferredLanguage: 'en',
        };
        await setDoc(userRef, {
          ...newAdmin,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile(newAdmin);
        setStatus('authorized');
        return;
      }

      // Check if Admin pre-authorized this verified email (Staff / Faculty / Student)
      if (!user.emailVerified) {
        setProfile(null);
        setStatus('needs_verification');
        return;
      }

      const authDocRef = doc(db, 'authorizedUsers', emailLower);
      const authSnap = await getDoc(authDocRef);
      if (authSnap.exists()) {
        const preAuth = authSnap.data();
        if (!preAuth.active) {
          setProfile(null);
          setStatus('inactive');
          return;
        }
        const assignedRole = preAuth.role;
        if (assignedRole !== 'staff' && assignedRole !== 'faculty' && assignedRole !== 'student') {
          setProfile(null);
          setStatus('unauthorized');
          return;
        }

        const newProfile: Record<string, unknown> = {
          uid: user.uid,
          email,
          displayName: String(preAuth.displayName || user.displayName || email.split('@')[0]),
          role: assignedRole,
          status: 'active',
          preferredLanguage: 'en',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (preAuth.departmentId) newProfile.departmentId = String(preAuth.departmentId);
        if (preAuth.departmentName) newProfile.departmentName = String(preAuth.departmentName);
        if (preAuth.identifier) newProfile.identifier = String(preAuth.identifier);
        if (preAuth.phone) newProfile.phone = String(preAuth.phone);
        if (preAuth.designation) newProfile.designation = String(preAuth.designation);
        if (Array.isArray(preAuth.assignedSubjects)) {
          newProfile.assignedSubjects = preAuth.assignedSubjects.slice(0, 40);
        }
        if (preAuth.semester) newProfile.semester = String(preAuth.semester);

        await setDoc(userRef, newProfile);
        setProfile(newProfile as unknown as UserProfile);
        setStatus('authorized');
        return;
      }

      // New Google / Auth user not pre-authorized by Admin:
      // NEVER auto-create Admin or Staff. Allow completing Student registration only.
      setProfile(null);
      setStatus('needs_student_profile');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      } catch (wrapped) {
        setErrorMessage(
          wrapped instanceof Error
            ? 'Unable to verify account permissions. Please contact your institution administrator.'
            : 'Authentication verification failed.'
        );
        setStatus('unauthorized');
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setStatus('unauthenticated');
        return;
      }
      setStatus('loading');
      await resolveProfile(user);
    });
    return unsub;
  }, [resolveProfile]);

  const applyPersistence = async (rememberMe: boolean) => {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  };

  const signInWithGoogle = async (rememberMe = true) => {
    setErrorMessage(null);
    await applyPersistence(rememberMe);
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string, rememberMe = true) => {
    setErrorMessage(null);
    await applyPersistence(rememberMe);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerStudent = async (data: StudentRegistrationInput) => {
    setErrorMessage(null);
    if (!data.password || data.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    const cred = await createUserWithEmailAndPassword(auth, data.email.trim(), data.password);
    const user = cred.user;

    const studentProfile: Record<string, unknown> = {
      uid: user.uid,
      email: user.email || data.email.trim(),
      displayName: data.fullName.trim().slice(0, 120),
      role: 'student',
      status: 'active',
      phone: data.mobileNumber.trim().slice(0, 32),
      identifier: data.registerNumber.trim().slice(0, 64),
      collegeName: data.collegeName.trim().slice(0, 160),
      departmentName: data.departmentName.trim().slice(0, 120),
      courseName: data.courseName.trim().slice(0, 140),
      academicYear: data.academicYear.trim().slice(0, 40),
      semester: data.semester.trim().slice(0, 64),
      preferredLanguage: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'users', user.uid), studentProfile);
    await sendEmailVerification(user);
    setProfile(studentProfile as unknown as UserProfile);
    setStatus('needs_verification');
  };

  const completeGoogleStudentRegistration = async (
    data: Omit<StudentRegistrationInput, 'email' | 'password'>
  ) => {
    setErrorMessage(null);
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('No authenticated Google session found.');
    }

    const studentProfile: Record<string, unknown> = {
      uid: user.uid,
      email: user.email,
      displayName: data.fullName.trim().slice(0, 120),
      role: 'student',
      status: 'active',
      phone: data.mobileNumber.trim().slice(0, 32),
      identifier: data.registerNumber.trim().slice(0, 64),
      collegeName: data.collegeName.trim().slice(0, 160),
      departmentName: data.departmentName.trim().slice(0, 120),
      courseName: data.courseName.trim().slice(0, 140),
      academicYear: data.academicYear.trim().slice(0, 40),
      semester: data.semester.trim().slice(0, 64),
      preferredLanguage: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'users', user.uid), studentProfile);
    setProfile(studentProfile as unknown as UserProfile);
    setStatus(user.emailVerified ? 'authorized' : 'needs_verification');
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('No active session.');
    await sendEmailVerification(auth.currentUser);
  };

  const checkEmailVerified = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      await resolveProfile(auth.currentUser);
      return true;
    }
    return false;
  };

  const resetPassword = async (email: string) => {
    setErrorMessage(null);
    await sendPasswordResetEmail(auth, email.trim());
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setStatus('unauthenticated');
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await resolveProfile(auth.currentUser);
    }
  };

  const logAudit = async (action: string, target?: string, details?: string) => {
    if (!auth.currentUser || !profile) return;
    try {
      await addDoc(collection(db, 'auditLogs'), {
        actorId: auth.currentUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: action.slice(0, 120),
        target: (target || '').slice(0, 200),
        details: (details || '').slice(0, 600),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit log failure
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        status,
        errorMessage,
        signInWithGoogle,
        signInWithEmail,
        registerStudent,
        completeGoogleStudentRegistration,
        resendVerificationEmail,
        checkEmailVerified,
        resetPassword,
        logout,
        refreshProfile,
        logAudit,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
