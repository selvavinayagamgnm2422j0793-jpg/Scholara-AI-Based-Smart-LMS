import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Download,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  Plus,
  Printer,
  ScrollText,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { DashboardShell, type NavGroup } from '../layout/DashboardShell';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  LoadingRows,
  Modal,
  SectionHeader,
  Select,
  StatTile,
  StatusText,
  Textarea,
} from '../ui/Primitives';
import {
  exportToCsv,
  exportToExcelXml,
  formatShortDate,
  printReportPdf,
  randomCode,
} from '../../lib/utils';
import type {
  AcademicYear,
  Announcement,
  AttendanceRecord,
  AuditLog,
  AuthorizedUser,
  Course,
  Department,
  Enrollment,
  Examination,
  ResultRecord,
  Semester,
  Subject,
  SystemSetting,
  TimetableSlot,
  UserProfile,
} from '../../types/lms';

const navGroups: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'People & Access',
    items: [
      { id: 'students', label: 'Student Management', icon: GraduationCap },
      { id: 'faculty', label: 'Staff Management', icon: Users },
      { id: 'permissions', label: 'User Permissions', icon: ShieldCheck },
    ],
  },
  {
    label: 'Academics',
    items: [
      { id: 'departments', label: 'Departments', icon: Building2 },
      { id: 'courses', label: 'Courses', icon: BookOpen },
      { id: 'subjects', label: 'Subjects', icon: FileText },
      { id: 'semesters', label: 'Semesters', icon: Calendar },
      { id: 'academicYears', label: 'Academic Years', icon: CalendarDays },
      { id: 'timetable', label: 'Timetable', icon: ClipboardList },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'attendance', label: 'Attendance', icon: CheckSquare },
      { id: 'exams', label: 'Examinations', icon: UserCheck },
      { id: 'results', label: 'Results & Certificates', icon: Award },
      { id: 'announcements', label: 'Announcements', icon: Megaphone },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'settings', label: 'System Settings', icon: Settings },
      { id: 'audit', label: 'Audit Logs', icon: ScrollText },
    ],
  },
];

const CHART_COLORS = ['#4F46E5', '#7C3AED', '#059669', '#D97706', '#64748B'];

export function AdminPortal() {
  const { firebaseUser, profile, logAudit, resetPassword } = useAuth();
  const [active, setActive] = useState('overview');
  const [loading, setLoading] = useState(true);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [authorized, setAuthorized] = useState<AuthorizedUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [timetables, setTimetables] = useState<TimetableSlot[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<SystemSetting>({
    id: 'institution',
    institutionName: 'Scholara College',
    institutionCode: 'SCH-01',
    lowAttendanceThreshold: 75,
    defaultLanguage: 'en',
    allowLateSubmissionsDefault: true,
    academicTerm: '2026-2027',
  });

  // Modal states
  const [userModal, setUserModal] = useState<'student' | 'faculty' | null>(null);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [timetableModalOpen, setTimetableModalOpen] = useState(false);
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [announceModalOpen, setAnnounceModalOpen] = useState(false);

  // Forms
  const [authForm, setAuthForm] = useState({
    email: '',
    displayName: '',
    departmentId: '',
    identifier: '',
    phone: '',
    designation: '',
    assignedSubjects: [] as string[],
    semester: '',
  });
  const [editingStaff, setEditingStaff] = useState<AuthorizedUser | null>(null);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', hodName: '', description: '' });
  const [courseForm, setCourseForm] = useState({ name: '', code: '', departmentId: '', durationYears: 4, credits: 160, description: '' });
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '', courseId: '', semesterName: '', credits: 4, facultyId: '' });
  const [semForm, setSemForm] = useState({ name: '', academicYearName: '', startDate: '', endDate: '', status: 'active' as 'active' | 'upcoming' | 'completed' });
  const [yearForm, setYearForm] = useState({ label: '', startDate: '', endDate: '', isCurrent: true });
  const [enrollForm, setEnrollForm] = useState({ studentId: '', courseId: '', semesterName: '' });
  const [ttForm, setTtForm] = useState({ day: 'Monday' as TimetableSlot['day'], startTime: '09:00', endTime: '10:00', subjectId: '', room: '' });
  const [certForm, setCertForm] = useState({ studentId: '', courseName: '', title: '' });
  const [announceForm, setAnnounceForm] = useState({ title: '', body: '', audience: 'all' as Announcement['audience'], priority: 'normal' as NonNullable<Announcement['priority']> });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const safeFetch = async <T,>(colName: string, lim = 100): Promise<T[]> => {
        try {
          const snap = await getDocs(query(collection(db, colName), limit(lim)));
          return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
        } catch {
          return [];
        }
      };

      const [u, authU, d, c, sub, sem, yr, enr, att, ex, res, tt, ann, aud, set] = await Promise.all([
        safeFetch<UserProfile>('users', 200),
        safeFetch<AuthorizedUser>('authorizedUsers', 200),
        safeFetch<Department>('departments', 100),
        safeFetch<Course>('courses', 100),
        safeFetch<Subject>('subjects', 150),
        safeFetch<Semester>('semesters', 50),
        safeFetch<AcademicYear>('academicYears', 30),
        safeFetch<Enrollment>('enrollments', 200),
        safeFetch<AttendanceRecord>('attendance', 300),
        safeFetch<Examination>('examinations', 100),
        safeFetch<ResultRecord>('results', 200),
        safeFetch<TimetableSlot>('timetables', 150),
        safeFetch<Announcement>('announcements', 100),
        safeFetch<AuditLog>('auditLogs', 100),
        safeFetch<SystemSetting>('settings', 10),
      ]);

      setUsers(u);
      setAuthorized(authU);
      setDepartments(d);
      setCourses(c);
      setSubjects(sub);
      setSemesters(sem);
      setYears(yr);
      setEnrollments(enr);
      setAttendance(att);
      setExams(ex);
      setResults(res);
      setTimetables(tt);
      setAnnouncements(ann);
      setAuditLogs(aud);
      const instSetting = set.find((s) => s.id === 'institution') || set[0];
      if (instSetting) setSettings(instSetting);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const students = users.filter((u) => u.role === 'student');
  const facultyUsers = users.filter((u) => u.role === 'staff' || u.role === 'faculty');
  const activeCourses = courses.filter((c) => c.status === 'active');

  const avgAttendance = attendance.length
    ? Math.round((attendance.filter((a) => a.status === 'present').length / attendance.length) * 100)
    : 0;
  const avgPerformance = results.length
    ? Math.round(
        (results.reduce((acc, r) => acc + (r.maxMarks ? r.totalMarks / r.maxMarks : 0), 0) /
          results.length) *
          100
      )
    : 0;

  const deptChartData = departments.map((dept) => ({
    name: dept.code,
    courses: courses.filter((c) => c.departmentId === dept.id).length,
    subjects: subjects.filter((s) => s.departmentId === dept.id).length,
  }));

  const attendanceChartData = [
    { name: 'Present', value: attendance.filter((a) => a.status === 'present').length },
    { name: 'Absent', value: attendance.filter((a) => a.status === 'absent').length },
    { name: 'On Leave', value: attendance.filter((a) => a.status === 'leave').length },
  ].filter((x) => x.value > 0);

  // Handlers
  const handleAuthorizeUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userModal) return;
    const emailLower = (editingStaff ? editingStaff.email : authForm.email).trim().toLowerCase();
    const dept = departments.find((d) => d.id === authForm.departmentId);
    const assignedRole = userModal === 'faculty' ? 'staff' : 'student';
    try {
      if (editingStaff) {
        const updatePayload: Record<string, unknown> = {
          displayName: authForm.displayName.trim(),
          role: editingStaff.role,
          active: editingStaff.active,
          assignedSubjects: authForm.assignedSubjects.slice(0, 40),
          updatedAt: serverTimestamp(),
        };
        if (dept) {
          updatePayload.departmentId = dept.id;
          updatePayload.departmentName = dept.name;
        }
        if (authForm.identifier.trim()) updatePayload.identifier = authForm.identifier.trim();
        if (authForm.phone.trim()) updatePayload.phone = authForm.phone.trim();
        if (authForm.designation.trim()) updatePayload.designation = authForm.designation.trim();
        if (authForm.semester.trim()) updatePayload.semester = authForm.semester.trim();

        await updateDoc(doc(db, 'authorizedUsers', editingStaff.id), updatePayload);
        // Also update linked user profile if they have already activated
        const linked = users.find((u) => u.email.toLowerCase() === emailLower);
        if (linked) {
          const userUpdate: Record<string, unknown> = {
            displayName: authForm.displayName.trim(),
            assignedSubjects: authForm.assignedSubjects.slice(0, 40),
            updatedAt: serverTimestamp(),
          };
          if (dept) {
            userUpdate.departmentId = dept.id;
            userUpdate.departmentName = dept.name;
          }
          if (authForm.identifier.trim()) userUpdate.identifier = authForm.identifier.trim();
          if (authForm.phone.trim()) userUpdate.phone = authForm.phone.trim();
          if (authForm.designation.trim()) userUpdate.designation = authForm.designation.trim();
          await updateDoc(doc(db, 'users', linked.uid), userUpdate);
        }
        await logAudit('EDIT_STAFF', emailLower, 'Updated staff details and assignments');
        toast.success('Staff details updated.');
      } else {
        const createPayload: Record<string, unknown> = {
          email: emailLower,
          displayName: authForm.displayName.trim(),
          role: assignedRole,
          active: true,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (dept) {
          createPayload.departmentId = dept.id;
          createPayload.departmentName = dept.name;
        }
        if (authForm.identifier.trim()) createPayload.identifier = authForm.identifier.trim();
        if (authForm.phone.trim()) createPayload.phone = authForm.phone.trim();
        if (authForm.designation.trim()) createPayload.designation = authForm.designation.trim();
        if (authForm.assignedSubjects.length > 0) {
          createPayload.assignedSubjects = authForm.assignedSubjects.slice(0, 40);
        }
        if (authForm.semester.trim()) createPayload.semester = authForm.semester.trim();

        await setDoc(doc(db, 'authorizedUsers', emailLower), createPayload);
        await logAudit(
          assignedRole === 'staff' ? 'CREATE_STAFF' : 'AUTHORIZE_STUDENT',
          emailLower,
          `Provisioned as ${assignedRole}`
        );
        // If Staff account created, attempt password setup email cleanly
        if (assignedRole === 'staff') {
          try {
            await resetPassword(emailLower);
            toast.success('Staff record created and password setup link sent (if account exists in Auth).');
          } catch {
            toast.success('Staff account authorized with STAFF role. They can sign in with Google or set a password.');
          }
        } else {
          toast.success('Student email authorized.');
        }
      }

      setAuthForm({
        email: '',
        displayName: '',
        departmentId: '',
        identifier: '',
        phone: '',
        designation: '',
        assignedSubjects: [],
        semester: '',
      });
      setEditingStaff(null);
      setUserModal(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save user record.');
    }
  };

  const handleStaffResetPassword = async (emailAddr: string) => {
    try {
      await resetPassword(emailAddr);
      await logAudit('STAFF_PASSWORD_RESET', emailAddr, 'Initiated password reset link');
      toast.success(`Password reset email sent to ${emailAddr}.`);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Could not send reset email. Ensure Email/Password auth is enabled in Firebase Console.'
      );
    }
  };

  const toggleAuthorizedActive = async (a: AuthorizedUser) => {
    try {
      await updateDoc(doc(db, 'authorizedUsers', a.id), {
        active: !a.active,
        updatedAt: serverTimestamp(),
      });
      await logAudit('TOGGLE_STAFF_ACTIVE', a.email, `Active set to ${!a.active}`);
      toast.success(`Authorization ${!a.active ? 'activated' : 'deactivated'}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const toggleUserStatus = async (u: UserProfile) => {
    const next = u.status === 'active' ? 'inactive' : 'active';
    try {
      await updateDoc(doc(db, 'users', u.uid), { status: next, updatedAt: serverTimestamp() });
      await logAudit('UPDATE_USER_STATUS', u.email, `Changed status to ${next}`);
      toast.success(`User marked ${next}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const removeAuthorizedEmail = async (emailId: string) => {
    try {
      await deleteDoc(doc(db, 'authorizedUsers', emailId));
      await logAudit('REVOKE_ALLOWLIST', emailId, 'Removed pre-authorized email');
      toast.success('Authorization removed.');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove authorization.');
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'departments'), {
        name: deptForm.name.trim(),
        code: deptForm.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, ''),
        hodName: deptForm.hodName.trim(),
        description: deptForm.description.trim(),
        createdAt: serverTimestamp(),
      });
      await logAudit('CREATE_DEPARTMENT', deptForm.code.toUpperCase(), deptForm.name);
      toast.success('Department created.');
      setDeptForm({ name: '', code: '', hodName: '', description: '' });
      setDeptModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create department.');
    }
  };

  const handleAddCourse = async (e: FormEvent) => {
    e.preventDefault();
    const dept = departments.find((d) => d.id === courseForm.departmentId);
    try {
      await addDoc(collection(db, 'courses'), {
        name: courseForm.name.trim(),
        code: courseForm.code.trim().toUpperCase(),
        departmentId: courseForm.departmentId,
        departmentName: dept?.name || '',
        durationYears: Number(courseForm.durationYears),
        credits: Number(courseForm.credits),
        status: 'active',
        description: courseForm.description.trim(),
        createdAt: serverTimestamp(),
      });
      await logAudit('CREATE_COURSE', courseForm.code.toUpperCase(), courseForm.name);
      toast.success('Course created.');
      setCourseForm({ name: '', code: '', departmentId: '', durationYears: 4, credits: 160, description: '' });
      setCourseModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create course.');
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    const course = courses.find((c) => c.id === subjectForm.courseId);
    const fac = facultyUsers.find((f) => f.uid === subjectForm.facultyId);
    try {
      const subRef = await addDoc(collection(db, 'subjects'), {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim().toUpperCase(),
        courseId: subjectForm.courseId,
        courseName: course?.name || '',
        departmentId: course?.departmentId || '',
        semesterName: subjectForm.semesterName.trim(),
        credits: Number(subjectForm.credits),
        facultyId: fac?.uid || '',
        facultyName: fac?.displayName || '',
        createdAt: serverTimestamp(),
      });
      if (fac) {
        await addDoc(collection(db, 'facultyAssignments'), {
          facultyId: fac.uid,
          facultyName: fac.displayName,
          subjectId: subRef.id,
          subjectName: subjectForm.name.trim(),
          courseId: subjectForm.courseId,
          courseName: course?.name || '',
          createdAt: serverTimestamp(),
        });
      }
      await logAudit('CREATE_SUBJECT', subjectForm.code.toUpperCase(), subjectForm.name);
      toast.success('Subject created.');
      setSubjectForm({ name: '', code: '', courseId: '', semesterName: '', credits: 4, facultyId: '' });
      setSubjectModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create subject.');
    }
  };

  const handleAddSemester = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'semesters'), {
        name: semForm.name.trim(),
        academicYearName: semForm.academicYearName.trim(),
        startDate: semForm.startDate,
        endDate: semForm.endDate,
        status: semForm.status,
        createdAt: serverTimestamp(),
      });
      toast.success('Semester added.');
      setSemForm({ name: '', academicYearName: '', startDate: '', endDate: '', status: 'active' });
      setSemesterModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add semester.');
    }
  };

  const handleAddYear = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'academicYears'), {
        label: yearForm.label.trim(),
        startDate: yearForm.startDate,
        endDate: yearForm.endDate,
        isCurrent: yearForm.isCurrent,
        createdAt: serverTimestamp(),
      });
      toast.success('Academic year added.');
      setYearForm({ label: '', startDate: '', endDate: '', isCurrent: true });
      setYearModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add academic year.');
    }
  };

  const handleEnrollStudent = async (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.uid === enrollForm.studentId);
    const course = courses.find((c) => c.id === enrollForm.courseId);
    if (!stu || !course) return;
    try {
      await addDoc(collection(db, 'enrollments'), {
        studentId: stu.uid,
        studentName: stu.displayName,
        studentEmail: stu.email,
        identifier: stu.identifier || '',
        courseId: course.id,
        courseName: course.name,
        semesterName: enrollForm.semesterName || stu.semester || '',
        status: 'enrolled',
        createdAt: serverTimestamp(),
      });
      await logAudit('ENROLL_STUDENT', stu.email, `Enrolled in ${course.name}`);
      toast.success('Student enrolled.');
      setEnrollModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to enroll student.');
    }
  };

  const handleAddTimetable = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === ttForm.subjectId);
    if (!sub) return;
    try {
      await addDoc(collection(db, 'timetables'), {
        day: ttForm.day,
        startTime: ttForm.startTime,
        endTime: ttForm.endTime,
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        courseName: sub.courseName || '',
        facultyId: sub.facultyId || '',
        facultyName: sub.facultyName || '',
        room: ttForm.room.trim(),
        createdAt: serverTimestamp(),
      });
      toast.success('Timetable slot scheduled.');
      setTimetableModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add slot.');
    }
  };

  const handleIssueCertificate = async (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.uid === certForm.studentId);
    if (!stu) return;
    try {
      await addDoc(collection(db, 'certificates'), {
        studentId: stu.uid,
        studentName: stu.displayName,
        courseName: certForm.courseName.trim(),
        title: certForm.title.trim(),
        issuedBy: settings.institutionName,
        verificationCode: randomCode('CERT'),
        issueDate: new Date().toISOString().slice(0, 10),
        createdAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        userId: stu.uid,
        title: 'New Certificate Issued',
        body: `You received "${certForm.title.trim()}".`,
        category: 'result',
        read: false,
        createdAt: serverTimestamp(),
      });
      await logAudit('ISSUE_CERTIFICATE', stu.email, certForm.title.trim());
      toast.success('Certificate issued.');
      setCertModalOpen(false);
      setCertForm({ studentId: '', courseName: '', title: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to issue certificate.');
    }
  };

  const handleAddAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    try {
      await addDoc(collection(db, 'announcements'), {
        title: announceForm.title.trim(),
        body: announceForm.body.trim(),
        audience: announceForm.audience,
        priority: announceForm.priority,
        authorId: firebaseUser.uid,
        authorName: profile.displayName,
        authorRole: 'admin',
        createdAt: serverTimestamp(),
      });
      await logAudit('POST_ANNOUNCEMENT', announceForm.title.trim(), `Audience: ${announceForm.audience}`);
      toast.success('Announcement published.');
      setAnnounceForm({ title: '', body: '', audience: 'all', priority: 'normal' });
      setAnnounceModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to post announcement.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'settings', 'institution'), {
        institutionName: settings.institutionName.trim(),
        institutionCode: (settings.institutionCode || '').trim(),
        lowAttendanceThreshold: Number(settings.lowAttendanceThreshold),
        defaultLanguage: settings.defaultLanguage || 'en',
        allowLateSubmissionsDefault: Boolean(settings.allowLateSubmissionsDefault),
        academicTerm: (settings.academicTerm || '').trim(),
        updatedAt: serverTimestamp(),
      });
      await logAudit('UPDATE_SETTINGS', 'institution', `Attendance threshold: ${settings.lowAttendanceThreshold}%`);
      toast.success('System settings saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const handleDeleteDoc = async (colName: string, id: string, label: string) => {
    try {
      await deleteDoc(doc(db, colName, id));
      await logAudit('DELETE_RECORD', `${colName}/${id}`, label);
      toast.success(`${label} removed.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  const renderUserSection = (roleType: 'student' | 'faculty') => {
    const roleUsers = roleType === 'student' ? students : facultyUsers;
    const roleAuth = authorized.filter((a) =>
      roleType === 'student' ? a.role === 'student' : a.role === 'staff' || a.role === 'faculty'
    );
    const label = roleType === 'student' ? 'Student' : 'Staff';
    return (
      <div className="space-y-6">
        <SectionHeader
          title={roleType === 'student' ? 'Student Management' : 'Staff Management'}
          subtitle={
            roleType === 'student'
              ? 'View self-registered and authorized students, manage enrollments, and control account status.'
              : 'Create and manage Staff accounts, assign departments and subjects, deactivate accounts, and send password resets.'
          }
          action={
            <div className="flex gap-2">
              {roleType === 'student' && (
                <Button variant="outline" size="sm" onClick={() => setEnrollModalOpen(true)}>
                  Enroll student
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  setEditingStaff(null);
                  setAuthForm({
                    email: '',
                    displayName: '',
                    departmentId: '',
                    identifier: '',
                    phone: '',
                    designation: '',
                    assignedSubjects: [],
                    semester: '',
                  });
                  setUserModal(roleType);
                }}
              >
                <Plus className="h-4 w-4" />
                {roleType === 'student' ? 'Authorize student' : 'Create staff account'}
              </Button>
            </div>
          }
        />

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Active &amp; Registered {label} Accounts ({roleUsers.length})
            </h3>
          </div>
          {loading ? (
            <div className="p-5"><LoadingRows /></div>
          ) : roleUsers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={`No signed-in ${label.toLowerCase()} accounts yet`}
                description={
                  roleType === 'student'
                    ? 'Students registered via the public Student Registration page will appear here.'
                    : 'Staff accounts created below will appear here once activated via Google or password setup.'
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">{roleType === 'student' ? 'Register No.' : 'Staff ID / Designation'}</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roleUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{u.displayName}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{u.departmentName || '—'}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{u.identifier || '—'}</span>
                        {u.designation ? ` · ${u.designation}` : ''}
                      </td>
                      <td className="px-5 py-3">
                        <StatusText tone={u.status === 'active' ? 'emerald' : 'rose'}>{u.status}</StatusText>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {roleType === 'faculty' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleStaffResetPassword(u.email)}
                            >
                              Reset password
                            </Button>
                          )}
                          <Button variant="outline" size="sm" onClick={() => void toggleUserStatus(u)}>
                            {u.status === 'active' ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {roleType === 'faculty' ? 'Staff Provisioning Directory' : 'Pre-authorized Student Emails'} ({roleAuth.length})
            </h3>
          </div>
          {roleAuth.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500">No records yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Department / Designation</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roleAuth.map((a) => {
                    const activated = users.some((u) => u.email.toLowerCase() === a.email.toLowerCase());
                    return (
                      <tr key={a.id}>
                        <td className="px-5 py-3 font-medium">
                          {a.displayName}
                          {a.identifier && <span className="block font-mono text-[11px] text-slate-500">{a.identifier}</span>}
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.email}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">
                          {[a.departmentName, a.designation].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-5 py-3">
                          <StatusText tone={!a.active ? 'rose' : activated ? 'emerald' : 'amber'}>
                            {!a.active ? 'deactivated' : activated ? 'active' : 'pending activation'}
                          </StatusText>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {roleType === 'faculty' && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setEditingStaff(a);
                                    setAuthForm({
                                      email: a.email,
                                      displayName: a.displayName,
                                      departmentId: a.departmentId || '',
                                      identifier: a.identifier || '',
                                      phone: a.phone || '',
                                      designation: a.designation || '',
                                      assignedSubjects: a.assignedSubjects || [],
                                      semester: a.semester || '',
                                    });
                                    setUserModal('faculty');
                                  }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void handleStaffResetPassword(a.email)}
                                >
                                  Reset
                                </Button>
                              </>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void toggleAuthorizedActive(a)}
                            >
                              {a.active ? 'Disable' : 'Enable'}
                            </Button>
                            <button
                              type="button"
                              onClick={() => void removeAuthorizedEmail(a.id)}
                              className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    );
  };

  const renderContent = () => {
    switch (active) {
      case 'overview':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Administration Overview"
              subtitle={`${settings.institutionName} · Term ${settings.academicTerm || '2026-2027'}`}
              action={
                <Button size="sm" onClick={() => setUserModal('student')}>
                  <Plus className="h-4 w-4" />
                  Authorize user
                </Button>
              }
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatTile label="Total Students" value={students.length} meta={`${authorized.filter((a) => a.role === 'student').length} authorized emails`} accent="indigo" />
              <StatTile label="Total Staff" value={facultyUsers.length} meta={`${authorized.filter((a) => a.role === 'staff' || a.role === 'faculty').length} authorized emails`} accent="violet" />
              <StatTile label="Active Courses" value={activeCourses.length} meta={`${departments.length} departments`} accent="emerald" />
              <StatTile label="Attendance Rate" value={`${avgAttendance}%`} meta={`${attendance.length} records logged`} accent="indigo" />
              <StatTile label="Academic Average" value={`${avgPerformance}%`} meta={`${results.length} published results`} accent="emerald" />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="p-6 lg:col-span-7">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                  Courses &amp; subjects by department
                </h3>
                {deptChartData.length === 0 ? (
                  <EmptyState
                    title="No department metrics yet"
                    description="Add departments, courses, and subjects to populate real-time analytics."
                    action={<Button size="sm" onClick={() => setActive('departments')}>Add department</Button>}
                  />
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={deptChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="courses" fill="#4F46E5" radius={[6, 6, 0, 0]} name="Courses" />
                        <Bar dataKey="subjects" fill="#7C3AED" radius={[6, 6, 0, 0]} name="Subjects" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
              <Card className="p-6 lg:col-span-5">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                  Attendance distribution
                </h3>
                {attendanceChartData.length === 0 ? (
                  <EmptyState
                    title="No attendance data yet"
                    description="Attendance records marked by faculty will appear here."
                  />
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={attendanceChartData} dataKey="value" nameKey="name" outerRadius={85} label>
                          {attendanceChartData.map((entry, idx) => (
                            <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          </div>
        );

      case 'students':
        return renderUserSection('student');

      case 'faculty':
        return renderUserSection('faculty');

      case 'permissions':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="User Permissions & Access Policy"
              subtitle="Role assignments are enforced server-side by Firestore Security Rules."
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="p-5">
                <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Administrator</p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Full management of users, allowlists, catalog, attendance corrections, certificates, settings, and immutable audit logs.
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-xs font-medium text-violet-600 dark:text-violet-400">Staff (Faculty)</p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Scoped to assigned subjects: materials, attendance, assignments, evaluations, exams, results, live classes, and AI Teaching Assistant.
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Student</p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Read-only access to enrolled content and private access strictly to own attendance, submissions, attempts, results, and certificates.
                </p>
              </Card>
            </div>
          </div>
        );

      case 'departments':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Department Management"
              subtitle="Academic departments across the institution."
              action={<Button size="sm" onClick={() => setDeptModalOpen(true)}><Plus className="h-4 w-4" />Add department</Button>}
            />
            {departments.length === 0 ? (
              <EmptyState title="No departments added" description="Create your first department to organize courses and faculty." action={<Button size="sm" onClick={() => setDeptModalOpen(true)}>Add department</Button>} />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {departments.map((d) => (
                  <Card key={d.id} className="p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{d.name}</h3>
                        <span className="font-mono text-xs text-slate-500">{d.code}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">HOD: {d.hodName || 'Unassigned'}</p>
                      {d.description && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{d.description}</p>}
                    </div>
                    <div className="mt-4 flex justify-end">
                      <button type="button" onClick={() => void handleDeleteDoc('departments', d.id, d.name)} className="text-xs text-rose-600 hover:underline cursor-pointer">Delete</button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'courses':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Course Management"
              subtitle="Degree programs mapped to academic departments."
              action={<Button size="sm" onClick={() => setCourseModalOpen(true)}><Plus className="h-4 w-4" />Add course</Button>}
            />
            {courses.length === 0 ? (
              <EmptyState title="No courses added" description="Add courses under your departments." action={<Button size="sm" onClick={() => setCourseModalOpen(true)}>Add course</Button>} />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Course</th>
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Duration / Credits</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {courses.map((c) => (
                      <tr key={c.id}>
                        <td className="px-5 py-3 font-medium">{c.name}</td>
                        <td className="px-5 py-3 font-mono text-xs">{c.code}</td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{c.departmentName || '—'}</td>
                        <td className="px-5 py-3 tabular-nums text-xs text-slate-500">{c.durationYears || 4} yrs · {c.credits || 0} cr</td>
                        <td className="px-5 py-3"><StatusText tone={c.status === 'active' ? 'emerald' : 'slate'}>{c.status}</StatusText></td>
                        <td className="px-5 py-3 text-right">
                          <button type="button" onClick={() => void handleDeleteDoc('courses', c.id, c.name)} className="text-xs text-rose-600 hover:underline cursor-pointer">Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'subjects':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Subject Management"
              subtitle="Map subjects to courses and assign faculty instructors."
              action={<Button size="sm" onClick={() => setSubjectModalOpen(true)}><Plus className="h-4 w-4" />Add subject</Button>}
            />
            {subjects.length === 0 ? (
              <EmptyState title="No subjects added" description="Create subjects and assign faculty members." action={<Button size="sm" onClick={() => setSubjectModalOpen(true)}>Add subject</Button>} />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Course / Sem</th>
                      <th className="px-5 py-3">Assigned Faculty</th>
                      <th className="px-5 py-3">Credits</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subjects.map((s) => (
                      <tr key={s.id}>
                        <td className="px-5 py-3 font-medium">{s.name}</td>
                        <td className="px-5 py-3 font-mono text-xs">{s.code}</td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">{s.courseName || '—'} · {s.semesterName || '—'}</td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{s.facultyName || 'Unassigned'}</td>
                        <td className="px-5 py-3 tabular-nums">{s.credits}</td>
                        <td className="px-5 py-3 text-right">
                          <button type="button" onClick={() => void handleDeleteDoc('subjects', s.id, s.name)} className="text-xs text-rose-600 hover:underline cursor-pointer">Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'semesters':
        return (
          <div className="space-y-6">
            <SectionHeader title="Semester Management" action={<Button size="sm" onClick={() => setSemesterModalOpen(true)}><Plus className="h-4 w-4" />Add semester</Button>} />
            {semesters.length === 0 ? (
              <EmptyState title="No semesters configured" description="Add academic semesters to structure schedules." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {semesters.map((s) => (
                  <Card key={s.id} className="p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-semibold">{s.name}</h3>
                      <StatusText tone={s.status === 'active' ? 'emerald' : 'slate'}>{s.status}</StatusText>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{s.academicYearName || '—'} · {s.startDate || ''} → {s.endDate || ''}</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'academicYears':
        return (
          <div className="space-y-6">
            <SectionHeader title="Academic Year Management" action={<Button size="sm" onClick={() => setYearModalOpen(true)}><Plus className="h-4 w-4" />Add year</Button>} />
            {years.length === 0 ? (
              <EmptyState title="No academic years configured" description="Add institutional academic years (e.g., 2026-2027)." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {years.map((y) => (
                  <Card key={y.id} className="p-5">
                    <h3 className="font-display text-base font-semibold">{y.label}</h3>
                    <p className="mt-1 text-xs text-slate-500">{y.startDate || ''} → {y.endDate || ''} · {y.isCurrent ? 'Current' : 'Past'}</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'timetable':
        return (
          <div className="space-y-6">
            <SectionHeader title="Timetable Management" action={<Button size="sm" onClick={() => setTimetableModalOpen(true)}><Plus className="h-4 w-4" />Schedule slot</Button>} />
            {timetables.length === 0 ? (
              <EmptyState title="No timetable slots yet" description="Add weekly class periods with room and faculty mapping." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Day</th>
                      <th className="px-5 py-3">Time</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Faculty</th>
                      <th className="px-5 py-3">Room</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {timetables.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-medium">{t.day}</td>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{t.startTime} – {t.endTime}</td>
                        <td className="px-5 py-3">{t.subjectName}</td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{t.facultyName || '—'}</td>
                        <td className="px-5 py-3 text-slate-500">{t.room || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'attendance':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Attendance Management"
              subtitle={`Low-attendance alert threshold: ${settings.lowAttendanceThreshold}%`}
              action={
                <Button variant="outline" size="sm" onClick={() => exportToCsv('attendance-report.csv', attendance.map((a) => ({ Date: a.date, Student: a.studentName || a.studentId, Subject: a.subjectName || a.subjectId, Status: a.status, Method: a.method })))}>
                  <Download className="h-4 w-4" /> Export CSV
                </Button>
              }
            />
            {attendance.length === 0 ? (
              <EmptyState title="No attendance records yet" description="Faculty attendance logs appear here automatically." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendance.slice(0, 80).map((a) => (
                      <tr key={a.id}>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{a.date}</td>
                        <td className="px-5 py-3">{a.studentName || a.studentId}</td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{a.subjectName || a.subjectId}</td>
                        <td className="px-5 py-3">
                          <StatusText tone={a.status === 'present' ? 'emerald' : a.status === 'leave' ? 'amber' : 'rose'}>{a.status}</StatusText>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500 uppercase">{a.method}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'exams':
        return (
          <div className="space-y-6">
            <SectionHeader title="Examination Management" subtitle="All online examinations created by faculty." />
            {exams.length === 0 ? (
              <EmptyState title="No examinations scheduled" description="Examinations created in the Faculty portal will appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Title</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Duration</th>
                      <th className="px-5 py-3">Total Marks</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {exams.map((ex) => (
                      <tr key={ex.id}>
                        <td className="px-5 py-3 font-medium">{ex.title}</td>
                        <td className="px-5 py-3">{ex.subjectName || ex.subjectId}</td>
                        <td className="px-5 py-3 tabular-nums">{ex.durationMinutes} min</td>
                        <td className="px-5 py-3 tabular-nums">{ex.totalMarks}</td>
                        <td className="px-5 py-3"><StatusText tone={ex.status === 'published' ? 'emerald' : 'slate'}>{ex.status}</StatusText></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'results':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Results & Certificates"
              subtitle="Published marks overview and digital certificate issuance."
              action={<Button size="sm" onClick={() => setCertModalOpen(true)}><Award className="h-4 w-4" />Issue certificate</Button>}
            />
            {results.length === 0 ? (
              <EmptyState title="No results published yet" description="Marks verified by faculty appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Marks</th>
                      <th className="px-5 py-3">Grade</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {results.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3 font-medium">{r.studentName || r.studentId}</td>
                        <td className="px-5 py-3">{r.subjectName || r.subjectId}</td>
                        <td className="px-5 py-3 tabular-nums">{r.totalMarks} / {r.maxMarks}</td>
                        <td className="px-5 py-3 font-semibold">{r.grade}</td>
                        <td className="px-5 py-3"><StatusText tone={r.published ? 'emerald' : 'amber'}>{r.published ? 'published' : 'draft'}</StatusText></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'announcements':
        return (
          <div className="space-y-6">
            <SectionHeader title="Announcements" action={<Button size="sm" onClick={() => setAnnounceModalOpen(true)}><Plus className="h-4 w-4" />New announcement</Button>} />
            {announcements.length === 0 ? (
              <EmptyState title="No announcements" description="Post updates to faculty, students, or the entire college." />
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => (
                  <Card key={a.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-sm font-semibold">{a.title}</h3>
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{a.body}</p>
                        <p className="mt-2 text-xs text-slate-500">Audience: {a.audience} · {formatShortDate(a.createdAt)}</p>
                      </div>
                      <button type="button" onClick={() => void handleDeleteDoc('announcements', a.id, a.title)} className="text-xs text-rose-600 hover:underline cursor-pointer">Delete</button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'reports':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Reports & Analytics"
              subtitle="Download authorized CSV, Excel, or printable PDF institutional reports."
              action={
                <div className="flex flex-wrap gap-2 no-print">
                  <Button variant="outline" size="sm" onClick={() => exportToCsv('scholara-results.csv', results.map((r) => ({ Student: r.studentName, Subject: r.subjectName, Marks: r.totalMarks, MaxMarks: r.maxMarks, Grade: r.grade })))}>
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => exportToExcelXml('scholara-results.xls', 'Results', results.map((r) => ({ Student: r.studentName || '', Subject: r.subjectName || '', Marks: r.totalMarks, MaxMarks: r.maxMarks, Grade: r.grade })))}>
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                  <Button size="sm" onClick={printReportPdf}>
                    <Printer className="h-3.5 w-3.5" /> Print / PDF
                  </Button>
                </div>
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile label="Total Enrollments" value={enrollments.length} accent="indigo" />
              <StatTile label="Average Attendance" value={`${avgAttendance}%`} accent="emerald" />
              <StatTile label="Average Score" value={`${avgPerformance}%`} accent="violet" />
              <StatTile label="Total Exams" value={exams.length} accent="slate" />
            </div>
            <Card className="p-6">
              <h3 className="font-display text-sm font-semibold mb-4">Department capacity overview</h3>
              <div className="h-72">
                {deptChartData.length === 0 ? (
                  <EmptyState title="No chart data" description="Add departments and courses to visualize institutional reports." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={deptChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="courses" fill="#4F46E5" name="Courses" />
                      <Bar dataKey="subjects" fill="#059669" name="Subjects" />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>
        );

      case 'settings':
        return (
          <div className="space-y-6">
            <SectionHeader title="System Settings" subtitle="Configure institution identity and academic defaults." />
            <Card className="max-w-2xl p-6">
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="set-name">Institution name</Label>
                    <Input id="set-name" value={settings.institutionName} onChange={(e) => setSettings((s) => ({ ...s, institutionName: e.target.value }))} required />
                  </div>
                  <div>
                    <Label htmlFor="set-code">Institution code</Label>
                    <Input id="set-code" value={settings.institutionCode || ''} onChange={(e) => setSettings((s) => ({ ...s, institutionCode: e.target.value }))} />
                  </div>
                  <div>
                    <Label htmlFor="set-att">Low-attendance alert threshold (%)</Label>
                    <Input id="set-att" type="number" min={30} max={100} value={settings.lowAttendanceThreshold} onChange={(e) => setSettings((s) => ({ ...s, lowAttendanceThreshold: Number(e.target.value) }))} required />
                  </div>
                  <div>
                    <Label htmlFor="set-term">Current academic term</Label>
                    <Input id="set-term" value={settings.academicTerm || ''} onChange={(e) => setSettings((s) => ({ ...s, academicTerm: e.target.value }))} />
                  </div>
                </div>
                <Button type="submit">Save settings</Button>
              </form>
            </Card>
          </div>
        );

      case 'audit':
        return (
          <div className="space-y-6">
            <SectionHeader title="Audit Logs" subtitle="Immutable history of administrative and academic actions." />
            {auditLogs.length === 0 ? (
              <EmptyState title="No audit events logged yet" description="Sensitive updates will automatically appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Action</th>
                      <th className="px-5 py-3">Actor</th>
                      <th className="px-5 py-3">Target</th>
                      <th className="px-5 py-3">Details</th>
                      <th className="px-5 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-5 py-3 font-mono text-xs">{log.action}</td>
                        <td className="px-5 py-3 text-xs">{log.actorName || log.actorId}</td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">{log.target || '—'}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{log.details || '—'}</td>
                        <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">{formatShortDate(log.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <DashboardShell roleTitle="Admin Portal" groups={navGroups} activeId={active} onSelect={setActive}>
      {renderContent()}

      {/* Create/Edit Staff or Authorize Student Modal */}
      <Modal
        open={userModal !== null}
        onClose={() => {
          setUserModal(null);
          setEditingStaff(null);
        }}
        title={
          userModal === 'faculty'
            ? editingStaff
              ? 'Edit Staff Details'
              : 'Create Staff Account'
            : 'Authorize Student Email'
        }
        subtitle={
          userModal === 'faculty'
            ? 'Assigns the STAFF role securely via protected authorization records. Staff activate via Google Sign-In or password reset link.'
            : 'Pre-authorize a student email if needed before self-registration.'
        }
      >
        <form onSubmit={handleAuthorizeUser} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="au-name">{userModal === 'faculty' ? 'Staff Name' : 'Full Name'}</Label>
              <Input
                id="au-name"
                value={authForm.displayName}
                onChange={(e) => setAuthForm((f) => ({ ...f, displayName: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label htmlFor="au-id">{userModal === 'faculty' ? 'Staff ID' : 'Register Number'}</Label>
              <Input
                id="au-id"
                value={authForm.identifier}
                onChange={(e) => setAuthForm((f) => ({ ...f, identifier: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="au-email">Email Address</Label>
              <Input
                id="au-email"
                type="email"
                value={authForm.email}
                disabled={Boolean(editingStaff)}
                onChange={(e) => setAuthForm((f) => ({ ...f, email: e.target.value }))}
                required
              />
            </div>
            <div>
              <Label htmlFor="au-phone">Mobile Number</Label>
              <Input
                id="au-phone"
                type="tel"
                value={authForm.phone}
                onChange={(e) => setAuthForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="au-dept">Department</Label>
              <Select
                id="au-dept"
                value={authForm.departmentId}
                onChange={(e) => setAuthForm((f) => ({ ...f, departmentId: e.target.value }))}
              >
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            {userModal === 'faculty' ? (
              <div>
                <Label htmlFor="au-desig">Designation</Label>
                <Input
                  id="au-desig"
                  placeholder="e.g., Assistant Professor"
                  value={authForm.designation}
                  onChange={(e) => setAuthForm((f) => ({ ...f, designation: e.target.value }))}
                />
              </div>
            ) : (
              <div>
                <Label htmlFor="au-sem">Semester</Label>
                <Input
                  id="au-sem"
                  placeholder="e.g., Semester 4"
                  value={authForm.semester}
                  onChange={(e) => setAuthForm((f) => ({ ...f, semester: e.target.value }))}
                />
              </div>
            )}
          </div>
          {userModal === 'faculty' && subjects.length > 0 && (
            <div>
              <Label>Assigned Subjects</Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2.5 space-y-1.5 dark:border-slate-700">
                {subjects.map((s) => {
                  const checked = authForm.assignedSubjects.includes(s.id);
                  return (
                    <label key={s.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAuthForm((f) => ({
                            ...f,
                            assignedSubjects: checked
                              ? f.assignedSubjects.filter((id) => id !== s.id)
                              : [...f.assignedSubjects, s.id],
                          }))
                        }
                        className="accent-indigo-600"
                      />
                      <span>{s.code} — {s.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <Button type="submit" className="w-full">
            {editingStaff ? 'Save changes' : userModal === 'faculty' ? 'Create Staff Account' : 'Authorize Student'}
          </Button>
        </form>
      </Modal>

      {/* Department Modal */}
      <Modal open={deptModalOpen} onClose={() => setDeptModalOpen(false)} title="Add Department">
        <form onSubmit={handleAddDepartment} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label>Department name</Label>
              <Input value={deptForm.name} onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div>
              <Label>Code</Label>
              <Input placeholder="CSE" value={deptForm.code} onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value }))} required />
            </div>
          </div>
          <div>
            <Label>Head of Department</Label>
            <Input value={deptForm.hodName} onChange={(e) => setDeptForm((f) => ({ ...f, hodName: e.target.value }))} />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={deptForm.description} onChange={(e) => setDeptForm((f) => ({ ...f, description: e.target.value }))} />
          </div>
          <Button type="submit" className="w-full">Create department</Button>
        </form>
      </Modal>

      {/* Course Modal */}
      <Modal open={courseModalOpen} onClose={() => setCourseModalOpen(false)} title="Add Course">
        <form onSubmit={handleAddCourse} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label>Course name</Label>
              <Input placeholder="B.E. Computer Science" value={courseForm.name} onChange={(e) => setCourseForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div>
              <Label>Code</Label>
              <Input placeholder="BECSE" value={courseForm.code} onChange={(e) => setCourseForm((f) => ({ ...f, code: e.target.value }))} required />
            </div>
          </div>
          <div>
            <Label>Department</Label>
            <Select value={courseForm.departmentId} onChange={(e) => setCourseForm((f) => ({ ...f, departmentId: e.target.value }))} required>
              <option value="">Select department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Duration (years)</Label>
              <Input type="number" min={1} max={10} value={courseForm.durationYears} onChange={(e) => setCourseForm((f) => ({ ...f, durationYears: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Total credits</Label>
              <Input type="number" min={1} max={400} value={courseForm.credits} onChange={(e) => setCourseForm((f) => ({ ...f, credits: Number(e.target.value) }))} />
            </div>
          </div>
          <Button type="submit" className="w-full">Create course</Button>
        </form>
      </Modal>

      {/* Subject Modal */}
      <Modal open={subjectModalOpen} onClose={() => setSubjectModalOpen(false)} title="Add Subject">
        <form onSubmit={handleAddSubject} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label>Subject name</Label>
              <Input placeholder="Database Management Systems" value={subjectForm.name} onChange={(e) => setSubjectForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div>
              <Label>Code</Label>
              <Input placeholder="CS401" value={subjectForm.code} onChange={(e) => setSubjectForm((f) => ({ ...f, code: e.target.value }))} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Course</Label>
              <Select value={subjectForm.courseId} onChange={(e) => setSubjectForm((f) => ({ ...f, courseId: e.target.value }))} required>
                <option value="">Select course</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Semester</Label>
              <Input placeholder="Semester 4" value={subjectForm.semesterName} onChange={(e) => setSubjectForm((f) => ({ ...f, semesterName: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Credits</Label>
              <Input type="number" min={0} max={20} value={subjectForm.credits} onChange={(e) => setSubjectForm((f) => ({ ...f, credits: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Assign Faculty</Label>
              <Select value={subjectForm.facultyId} onChange={(e) => setSubjectForm((f) => ({ ...f, facultyId: e.target.value }))}>
                <option value="">Unassigned</option>
                {facultyUsers.map((f) => <option key={f.uid} value={f.uid}>{f.displayName}</option>)}
              </Select>
            </div>
          </div>
          <Button type="submit" className="w-full">Create subject</Button>
        </form>
      </Modal>

      {/* Semester Modal */}
      <Modal open={semesterModalOpen} onClose={() => setSemesterModalOpen(false)} title="Add Semester">
        <form onSubmit={handleAddSemester} className="space-y-4">
          <Input placeholder="Semester name (e.g. Semester 5)" value={semForm.name} onChange={(e) => setSemForm((f) => ({ ...f, name: e.target.value }))} required />
          <Input placeholder="Academic year (e.g. 2026-2027)" value={semForm.academicYearName} onChange={(e) => setSemForm((f) => ({ ...f, academicYearName: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" value={semForm.startDate} onChange={(e) => setSemForm((f) => ({ ...f, startDate: e.target.value }))} />
            <Input type="date" value={semForm.endDate} onChange={(e) => setSemForm((f) => ({ ...f, endDate: e.target.value }))} />
          </div>
          <Select value={semForm.status} onChange={(e) => setSemForm((f) => ({ ...f, status: e.target.value as 'active' | 'upcoming' | 'completed' }))}>
            <option value="active">Active</option>
            <option value="upcoming">Upcoming</option>
            <option value="completed">Completed</option>
          </Select>
          <Button type="submit" className="w-full">Save semester</Button>
        </form>
      </Modal>

      {/* Academic Year Modal */}
      <Modal open={yearModalOpen} onClose={() => setYearModalOpen(false)} title="Add Academic Year">
        <form onSubmit={handleAddYear} className="space-y-4">
          <Input placeholder="Label (e.g. 2026-2027)" value={yearForm.label} onChange={(e) => setYearForm((f) => ({ ...f, label: e.target.value }))} required />
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" value={yearForm.startDate} onChange={(e) => setYearForm((f) => ({ ...f, startDate: e.target.value }))} />
            <Input type="date" value={yearForm.endDate} onChange={(e) => setYearForm((f) => ({ ...f, endDate: e.target.value }))} />
          </div>
          <Button type="submit" className="w-full">Save academic year</Button>
        </form>
      </Modal>

      {/* Enroll Modal */}
      <Modal open={enrollModalOpen} onClose={() => setEnrollModalOpen(false)} title="Enroll Student in Course">
        <form onSubmit={handleEnrollStudent} className="space-y-4">
          <Select value={enrollForm.studentId} onChange={(e) => setEnrollForm((f) => ({ ...f, studentId: e.target.value }))} required>
            <option value="">Select student</option>
            {students.map((s) => <option key={s.uid} value={s.uid}>{s.displayName} ({s.email})</option>)}
          </Select>
          <Select value={enrollForm.courseId} onChange={(e) => setEnrollForm((f) => ({ ...f, courseId: e.target.value }))} required>
            <option value="">Select course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Input placeholder="Semester" value={enrollForm.semesterName} onChange={(e) => setEnrollForm((f) => ({ ...f, semesterName: e.target.value }))} />
          <Button type="submit" className="w-full">Enroll student</Button>
        </form>
      </Modal>

      {/* Timetable Modal */}
      <Modal open={timetableModalOpen} onClose={() => setTimetableModalOpen(false)} title="Schedule Timetable Slot">
        <form onSubmit={handleAddTimetable} className="space-y-4">
          <Select value={ttForm.day} onChange={(e) => setTtForm((f) => ({ ...f, day: e.target.value as TimetableSlot['day'] }))}>
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" value={ttForm.startTime} onChange={(e) => setTtForm((f) => ({ ...f, startTime: e.target.value }))} required />
            <Input type="time" value={ttForm.endTime} onChange={(e) => setTtForm((f) => ({ ...f, endTime: e.target.value }))} required />
          </div>
          <Select value={ttForm.subjectId} onChange={(e) => setTtForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <Input placeholder="Room / Lab" value={ttForm.room} onChange={(e) => setTtForm((f) => ({ ...f, room: e.target.value }))} />
          <Button type="submit" className="w-full">Save slot</Button>
        </form>
      </Modal>

      {/* Certificate Modal */}
      <Modal open={certModalOpen} onClose={() => setCertModalOpen(false)} title="Issue Digital Certificate">
        <form onSubmit={handleIssueCertificate} className="space-y-4">
          <Select value={certForm.studentId} onChange={(e) => setCertForm((f) => ({ ...f, studentId: e.target.value }))} required>
            <option value="">Select student</option>
            {students.map((s) => <option key={s.uid} value={s.uid}>{s.displayName}</option>)}
          </Select>
          <Input placeholder="Certificate title" value={certForm.title} onChange={(e) => setCertForm((f) => ({ ...f, title: e.target.value }))} required />
          <Input placeholder="Course / Program name" value={certForm.courseName} onChange={(e) => setCertForm((f) => ({ ...f, courseName: e.target.value }))} required />
          <Button type="submit" className="w-full">Issue certificate</Button>
        </form>
      </Modal>

      {/* Announcement Modal */}
      <Modal open={announceModalOpen} onClose={() => setAnnounceModalOpen(false)} title="Post Announcement">
        <form onSubmit={handleAddAnnouncement} className="space-y-4">
          <Input placeholder="Announcement title" value={announceForm.title} onChange={(e) => setAnnounceForm((f) => ({ ...f, title: e.target.value }))} required />
          <Textarea rows={4} placeholder="Write the announcement..." value={announceForm.body} onChange={(e) => setAnnounceForm((f) => ({ ...f, body: e.target.value }))} required />
          <div className="grid grid-cols-2 gap-3">
            <Select value={announceForm.audience} onChange={(e) => setAnnounceForm((f) => ({ ...f, audience: e.target.value as Announcement['audience'] }))}>
              <option value="all">All users</option>
              <option value="faculty">Staff (Faculty) only</option>
              <option value="student">Students only</option>
            </Select>
            <Select value={announceForm.priority} onChange={(e) => setAnnounceForm((f) => ({ ...f, priority: e.target.value as NonNullable<Announcement['priority']> }))}>
              <option value="normal">Normal</option>
              <option value="important">Important</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          <Button type="submit" className="w-full">Publish announcement</Button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
