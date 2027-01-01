import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Printer,
  Sparkles,
  UserCog,
  Video,
  ClipboardList,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import {
  MATERIAL_ACCEPT_ATTRIBUTE,
  MAX_SUBMISSION_FILE_BYTES,
  SUPABASE_BUCKETS,
  canPreviewMaterialInline,
  formatFileSize,
  openMaterialResource,
  parseSupabaseRef,
  requestSignedDownloadUrl,
  startSupabaseDirectUpload,
  validateEducationalFile,
} from '../../lib/supabaseStorage';
import { useAuth } from '../../context/AuthContext';
import { DashboardShell, type NavGroup } from '../layout/DashboardShell';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  SectionHeader,
  Select,
  StatTile,
  StatusText,
  Textarea,
} from '../ui/Primitives';
import { AiWorkspace } from '../ai/AiWorkspace';
import {
  AnnouncementsFeed,
  MessagesView,
  NotificationsListView,
  ProfileSettingsView,
} from '../shared/SharedModules';
import { formatShortDate, printReportPdf, safeUrl } from '../../lib/utils';
import type {
  Announcement,
  Assignment,
  AttendanceRecord,
  Certificate,
  Enrollment,
  ExamAttempt,
  Examination,
  LiveClass,
  ResultRecord,
  StudyMaterial,
  Subject,
  Submission,
  TimetableSlot,
} from '../../types/lms';

const navGroups: NavGroup[] = [
  {
    label: 'Learning',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
      { id: 'courses', label: 'My Courses', icon: BookOpen },
      { id: 'subjects', label: 'My Subjects', icon: FileText },
      { id: 'materials', label: 'Study Materials', icon: FileText },
      { id: 'attendance', label: 'My Attendance', icon: CheckSquare },
    ],
  },
  {
    label: 'Assessments',
    items: [
      { id: 'assignments', label: 'Assignments', icon: ClipboardList },
      { id: 'exams', label: 'Online Examinations', icon: GraduationCap },
      { id: 'results', label: 'Marks & Results', icon: Award },
      { id: 'progress', label: 'Learning Progress', icon: BarChart3 },
    ],
  },
  {
    label: 'Schedule & Updates',
    items: [
      { id: 'timetable', label: 'Class Timetable', icon: Calendar },
      { id: 'live', label: 'Live Classes', icon: Video },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'messages', label: 'Messages', icon: MessageSquare },
    ],
  },
  {
    label: 'AI & Credentials',
    items: [
      { id: 'ai', label: 'AI Study Assistant', icon: Sparkles },
      { id: 'career', label: 'AI Career Guidance', icon: Compass },
      { id: 'certificates', label: 'Certificates', icon: Award },
      { id: 'profile', label: 'Profile Settings', icon: UserCog },
    ],
  },
];

export function StudentPortal() {
  const { firebaseUser, profile } = useAuth();
  const [active, setActive] = useState('overview');

  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);

  // Submission modal
  const [submitAsg, setSubmitAsg] = useState<Assignment | null>(null);
  const [subContent, setSubContent] = useState('');
  const [subFile, setSubFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [subProgress, setSubProgress] = useState<number | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [matSubjectFilter, setMatSubjectFilter] = useState('');
  const [previewMat, setPreviewMat] = useState<StudyMaterial | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Exam runner state
  const [activeExam, setActiveExam] = useState<Examination | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);

  const uid = firebaseUser?.uid || '';

  const loadAll = useCallback(async () => {
    if (!uid) return;
    const safe = async <T,>(fn: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await fn();
      } catch {
        return [];
      }
    };

    const [enr, sub, mat, att, asg, subs, ex, attmp, res, tt, lv, ann, cert] = await Promise.all([
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'enrollments'), where('studentId', '==', uid), limit(30)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'subjects'), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'studyMaterials'), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyMaterial, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'attendance'), where('studentId', '==', uid), limit(250)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'assignments'), where('status', '==', 'published'), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assignment, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'submissions'), where('studentId', '==', uid), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Submission, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'examinations'), where('status', '==', 'published'), limit(60)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Examination, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'examAttempts'), where('studentId', '==', uid), limit(60)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamAttempt, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'results'), where('studentId', '==', uid), where('published', '==', true), limit(80)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResultRecord, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'timetables'), limit(80)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TimetableSlot, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'liveClasses'), limit(50)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveClass, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'announcements'), where('audience', 'in', ['all', 'student']), limit(40)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'certificates'), where('studentId', '==', uid), limit(40)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Certificate, 'id'>) }));
      }),
    ]);

    const enrolledCourseIds = new Set(enr.map((e) => e.courseId));
    const enrolledSubjects = enrolledCourseIds.size ? sub.filter((s) => enrolledCourseIds.has(s.courseId)) : sub;
    const enrolledSubjectIds = new Set(enrolledSubjects.map((s) => s.id));
    setEnrollments(enr);
    setSubjects(enrolledSubjects);
    setMaterials(
      enrolledCourseIds.size
        ? mat.filter(
            (m) =>
              (!m.status || m.status === 'published') &&
              m.published !== false &&
              (enrolledSubjectIds.has(m.subjectId) || (m.courseId ? enrolledCourseIds.has(m.courseId) : false))
          )
        : []
    );
    setAttendance(att);
    setAssignments(enrolledCourseIds.size ? asg.filter((a) => !a.courseId || enrolledCourseIds.has(a.courseId)) : asg);
    setSubmissions(subs);
    setExams(enrolledCourseIds.size ? ex.filter((e) => !e.courseId || enrolledCourseIds.has(e.courseId)) : ex);
    setAttempts(attmp);
    setResults(res);
    setTimetable(enrolledCourseIds.size ? tt.filter((t) => !t.courseId || enrolledCourseIds.has(t.courseId)) : tt);
    setLiveClasses(enrolledCourseIds.size ? lv.filter((l) => !l.courseId || enrolledCourseIds.has(l.courseId)) : lv);
    setAnnouncements(ann);
    setCertificates(cert);
  }, [uid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Countdown timer during online examination
  useEffect(() => {
    if (!activeExam || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          void submitActiveExam();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeExam, secondsLeft > 0]);

  const attendancePct = attendance.length
    ? Math.round((attendance.filter((a) => a.status === 'present').length / attendance.length) * 100)
    : 0;
  const avgMarksPct = results.length
    ? Math.round(
        (results.reduce((acc, r) => acc + (r.maxMarks ? r.totalMarks / r.maxMarks : 0), 0) /
          results.length) *
          100
      )
    : 0;

  const submittedIds = new Set(submissions.map((s) => s.assignmentId));
  const pendingAssignments = assignments.filter((a) => !submittedIds.has(a.id));

  const handleOpenResource = async (key: string, params: Parameters<typeof openMaterialResource>[0]) => {
    setOpeningId(key);
    try {
      await openMaterialResource(params);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to open file.');
    } finally {
      setOpeningId(null);
    }
  };

  const handlePreviewMaterial = async (m: StudyMaterial) => {
    setPreviewMat(m);
    setPreviewUrl('');
    setPreviewError('');
    setPreviewLoading(true);
    try {
      const ref = parseSupabaseRef(m.fileUrl);
      const bucket = m.bucketName || m.storageBucket || ref?.bucket || '';
      const objectPath = m.storagePath || ref?.objectPath || '';
      let url = '';
      if (bucket && objectPath && !objectPath.startsWith('materials/')) {
        url = await requestSignedDownloadUrl({
          bucket,
          objectPath,
          disposition: 'inline',
        });
      } else if (m.fileUrl && m.fileUrl.startsWith('https://')) {
        url = m.fileUrl;
      } else {
        throw new Error('This resource does not have a valid storage path or HTTPS link.');
      }
      setPreviewUrl(url);
    } catch (err: unknown) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to load preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAssignmentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!submitAsg || !profile) return;
    setSubmitting(true);
    setSubProgress(null);
    try {
      let fileUrl = '';
      let fileName = '';
      let storageProvider: Submission['storageProvider'] | undefined;
      let storageBucket = '';
      let storagePath = '';
      let fileSizeBytes: number | undefined;
      let mimeType = '';

      if (subFile) {
        const validation = validateEducationalFile(subFile, MAX_SUBMISSION_FILE_BYTES);
        if (!validation.ok) {
          toast.error(validation.error || 'Invalid attachment.');
          setSubmitting(false);
          return;
        }
        setSubProgress(0);
        const handle = startSupabaseDirectUpload({
          bucket: SUPABASE_BUCKETS.submissions,
          file: subFile,
          contentType: validation.contentType || 'application/octet-stream',
          assignmentId: submitAsg.id,
          onProgress: (pct) => setSubProgress(pct),
        });
        const uploaded = await handle.promise;
        fileUrl = uploaded.permanentUrl;
        fileName = uploaded.fileName;
        storageProvider = 'supabase';
        storageBucket = uploaded.bucket;
        storagePath = uploaded.objectPath;
        fileSizeBytes = uploaded.sizeBytes;
        mimeType = uploaded.contentType;
      }

      const isLate = submitAsg.dueDate ? new Date().toISOString().slice(0, 10) > submitAsg.dueDate : false;
      const payload: Record<string, unknown> = {
        assignmentId: submitAsg.id,
        assignmentTitle: submitAsg.title,
        subjectId: submitAsg.subjectId,
        studentId: uid,
        studentName: profile.displayName,
        facultyId: submitAsg.facultyId,
        content: subContent.trim().slice(0, 3900),
        fileUrl,
        fileName,
        isLate,
        status: 'submitted',
        maxMarks: submitAsg.maxMarks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (storageProvider && storageBucket && storagePath) {
        payload.storageProvider = storageProvider;
        payload.storageBucket = storageBucket;
        payload.storagePath = storagePath;
        payload.mimeType = mimeType;
        if (fileSizeBytes && fileSizeBytes > 0) payload.fileSizeBytes = fileSizeBytes;
      }

      await addDoc(collection(db, 'submissions'), payload);
      toast.success('Assignment submitted.');
      setSubmitAsg(null);
      setSubContent('');
      setSubFile(null);
      setSubProgress(null);
      await loadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit assignment.');
    } finally {
      setSubmitting(false);
      setSubProgress(null);
    }
  };

  const startExam = async (exam: Examination) => {
    if (!profile) return;
    try {
      const attemptRef = await addDoc(collection(db, 'examAttempts'), {
        examId: exam.id,
        examTitle: exam.title,
        subjectId: exam.subjectId,
        studentId: uid,
        studentName: profile.displayName,
        facultyId: exam.facultyId,
        answers: {},
        autoScore: 0,
        totalScore: 0,
        totalMarks: exam.totalMarks,
        status: 'in_progress',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveExam(exam);
      setActiveAttemptId(attemptRef.id);
      setAnswers({});
      setSecondsLeft(exam.durationMinutes * 60);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start exam.');
    }
  };

  const submitActiveExam = async () => {
    if (!activeExam || !activeAttemptId) return;
    const qs = activeExam.questions || [];
    let autoScore = 0;
    qs.forEach((q) => {
      if (q.type !== 'descriptive' && answers[q.id] && q.correctAnswer) {
        if (answers[q.id].trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()) {
          autoScore += q.marks;
        }
      }
    });
    try {
      await updateDoc(doc(db, 'examAttempts', activeAttemptId), {
        answers,
        autoScore,
        totalScore: autoScore,
        status: 'submitted',
        updatedAt: serverTimestamp(),
      });
      toast.success(`Exam submitted. Objective score: ${autoScore} / ${activeExam.totalMarks}`);
      setActiveExam(null);
      setActiveAttemptId(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit exam.');
    }
  };

  const facultyContacts = Array.from(
    new Map(
      subjects
        .filter((s) => s.facultyId)
        .map((s) => [s.facultyId!, { id: s.facultyId!, name: s.facultyName || 'Faculty', roleLabel: s.name }])
    ).values()
  );

  const progressChartData = results.map((r) => ({
    name: r.subjectName?.slice(0, 12) || 'Subject',
    percentage: r.maxMarks ? Math.round((r.totalMarks / r.maxMarks) * 100) : 0,
  }));

  const perfSummaryText = `Attendance: ${attendancePct}% (${attendance.filter((a) => a.status === 'present').length}/${attendance.length} present)\nAverage Marks: ${avgMarksPct}%\nSubjects:\n${results.map((r) => `- ${r.subjectName}: ${r.totalMarks}/${r.maxMarks} (${r.grade})`).join('\n')}`;

  const fmtTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const renderContent = () => {
    switch (active) {
      case 'overview':
        return (
          <div className="space-y-6">
            <SectionHeader
              title={`Welcome back, ${profile?.displayName || 'Student'}`}
              subtitle={`${profile?.departmentName || 'Academic Portal'} ${profile?.semester ? `· ${profile.semester}` : ''}`}
            />
            {attendance.length > 0 && attendancePct < 75 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                Attendance alert: Your overall attendance is {attendancePct}%, below the 75% institutional threshold.
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile label="Enrolled Courses" value={enrollments.length} accent="indigo" />
              <StatTile label="Attendance Rate" value={`${attendancePct}%`} meta={`${attendance.length} sessions`} accent={attendancePct < 75 && attendance.length > 0 ? 'amber' : 'emerald'} />
              <StatTile label="Pending Assignments" value={pendingAssignments.length} accent="violet" />
              <StatTile label="Average Score" value={`${avgMarksPct}%`} meta={`${results.length} published`} accent="emerald" />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="p-6 lg:col-span-7">
                <h3 className="font-display text-sm font-semibold mb-4">Academic performance (%)</h3>
                {progressChartData.length === 0 ? (
                  <EmptyState title="No published results yet" description="Your subject scores will appear here once faculty publish results." />
                ) : (
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={progressChartData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Bar dataKey="percentage" fill="#059669" radius={[6, 6, 0, 0]} name="Score %" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
              <div className="lg:col-span-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">Latest announcements</h3>
                <AnnouncementsFeed items={announcements.slice(0, 3)} />
              </div>
            </div>
          </div>
        );

      case 'courses':
        return (
          <div className="space-y-6">
            <SectionHeader title="My Courses" subtitle="Programs you are currently enrolled in." />
            {enrollments.length === 0 ? (
              <EmptyState title="No active enrollments" description="Contact your college Administrator to be enrolled in your course." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {enrollments.map((e) => (
                  <Card key={e.id} className="p-5">
                    <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">{e.semesterName || 'Active Semester'}</p>
                    <h3 className="mt-1 font-display text-base font-semibold">{e.courseName}</h3>
                    <p className="mt-1 text-xs text-slate-500">Status: {e.status}</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'subjects':
        return (
          <div className="space-y-6">
            <SectionHeader title="My Subjects" />
            {subjects.length === 0 ? (
              <EmptyState title="No subjects found" description="Subjects assigned to your enrolled course will appear here." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {subjects.map((s) => (
                  <Card key={s.id} className="p-5">
                    <p className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{s.code}</p>
                    <h3 className="mt-1 font-display text-sm font-semibold">{s.name}</h3>
                    <p className="mt-2 text-xs text-slate-500">Faculty: {s.facultyName || 'TBA'} · {s.credits} credits</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'materials': {
        const filteredMaterials = matSubjectFilter
          ? materials.filter((m) => m.subjectId === matSubjectFilter)
          : materials;
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Study Materials"
              subtitle="Lecture notes, presentations, spreadsheets, and verified resources for your enrolled subjects."
              action={
                subjects.length > 0 ? (
                  <Select
                    value={matSubjectFilter}
                    onChange={(e) => setMatSubjectFilter(e.target.value)}
                    className="h-9 w-48 text-xs"
                  >
                    <option value="">All enrolled subjects</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                    ))}
                  </Select>
                ) : undefined
              }
            />
            {filteredMaterials.length === 0 ? (
              <EmptyState title="No materials published yet" description="Resources published by your Staff for enrolled subjects will appear here." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredMaterials.map((m) => {
                  const sizeVal = m.fileSize ?? m.fileSizeBytes;
                  const canInline = canPreviewMaterialInline(m);
                  return (
                    <Card key={m.id} className="p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 uppercase tracking-wide">
                            {m.fileType} · {m.subjectName || 'Subject'}
                          </p>
                          {sizeVal ? (
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {formatFileSize(sizeVal)}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {m.title}
                        </h3>
                        {m.description && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {m.description}
                          </p>
                        )}
                        <p className="mt-2 text-[11px] text-slate-400 truncate">
                          {m.fileName ? `${m.fileName} · ` : 'HTTPS Link · '}
                          {m.facultyName ? `${m.facultyName} · ` : ''}
                          {formatShortDate(m.updatedAt || m.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={openingId === `${m.id}:view`}
                          onClick={() => {
                            if (canInline) {
                              void handlePreviewMaterial(m);
                            } else {
                              void handleOpenResource(`${m.id}:view`, {
                                fileUrl: m.fileUrl,
                                storageBucket: m.storageBucket,
                                bucketName: m.bucketName,
                                storagePath: m.storagePath,
                                fileName: m.fileName || m.title,
                                mode: 'view',
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400 cursor-pointer"
                        >
                          {openingId === `${m.id}:view` ? 'Opening...' : canInline ? 'Preview' : 'View'} <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={openingId === `${m.id}:download`}
                          onClick={() =>
                            void handleOpenResource(`${m.id}:download`, {
                              fileUrl: m.fileUrl,
                              storageBucket: m.storageBucket,
                              bucketName: m.bucketName,
                              storagePath: m.storagePath,
                              fileName: m.fileName || m.title,
                              mode: 'download',
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 disabled:opacity-50 dark:text-slate-300 dark:hover:text-indigo-400 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" /> {openingId === `${m.id}:download` ? 'Preparing...' : 'Download'}
                        </button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      case 'attendance':
        return (
          <div className="space-y-6">
            <SectionHeader title="My Attendance" subtitle={`Overall attendance rate: ${attendancePct}%`} />
            {attendance.length === 0 ? (
              <EmptyState title="No attendance records yet" description="Your subject-wise attendance logs will appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Subject</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Note</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendance.map((a) => (
                      <tr key={a.id}>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{a.date}</td>
                        <td className="px-5 py-3">{a.subjectName}</td>
                        <td className="px-5 py-3"><StatusText tone={a.status === 'present' ? 'emerald' : a.status === 'leave' ? 'amber' : 'rose'}>{a.status}</StatusText></td>
                        <td className="px-5 py-3 text-xs text-slate-500">{a.correctionNote || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'assignments':
        return (
          <div className="space-y-6">
            <SectionHeader title="Assignments" subtitle="Track deadlines, upload submissions, and read faculty feedback." />
            {assignments.length === 0 ? (
              <EmptyState title="No active assignments" description="Published assignments from your faculty will appear here." />
            ) : (
              <div className="space-y-3">
                {assignments.map((a) => {
                  const sub = submissions.find((s) => s.assignmentId === a.id);
                  return (
                    <Card key={a.id} className="p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <h3 className="font-display text-sm font-semibold">{a.title}</h3>
                          <p className="mt-1 text-xs text-slate-500">{a.subjectName} · Due {a.dueDate} · Max {a.maxMarks} marks</p>
                          {a.instructions && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{a.instructions}</p>}
                          {sub?.feedback && (
                            <p className="mt-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
                              Feedback ({sub.marks}/{sub.maxMarks || a.maxMarks}): {sub.feedback}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0">
                          {sub ? (
                            <StatusText tone={sub.status === 'graded' ? 'emerald' : 'indigo'}>
                              {sub.status === 'graded' ? `Graded · ${sub.marks}/${sub.maxMarks || a.maxMarks}` : 'Submitted'}
                            </StatusText>
                          ) : (
                            <Button size="sm" onClick={() => setSubmitAsg(a)}>Submit work</Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'exams':
        return (
          <div className="space-y-6">
            <SectionHeader title="Online Examinations" subtitle="Timed assessments with automatic grading for objective questions." />
            {exams.length === 0 ? (
              <EmptyState title="No examinations available" description="Published examinations will appear here." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {exams.map((ex) => {
                  const attempt = attempts.find((a) => a.examId === ex.id && a.status !== 'in_progress');
                  return (
                    <Card key={ex.id} className="p-5 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">{ex.subjectName}</p>
                        <h3 className="mt-1 font-display text-base font-semibold">{ex.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">{ex.durationMinutes} min · {ex.totalMarks} marks · Deadline {ex.deadline || '—'}</p>
                      </div>
                      {attempt ? (
                        <StatusText tone="emerald">
                          Submitted · Score {attempt.totalScore ?? attempt.autoScore ?? 0}/{ex.totalMarks}
                        </StatusText>
                      ) : (
                        <Button size="sm" onClick={() => void startExam(ex)}>Start exam</Button>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'results':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Marks & Results"
              action={<Button variant="outline" size="sm" onClick={printReportPdf} className="no-print"><Printer className="h-3.5 w-3.5" />Print grade sheet</Button>}
            />
            {results.length === 0 ? (
              <EmptyState title="No published results yet" description="Results published by your faculty appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr><th className="px-5 py-3">Subject</th><th className="px-5 py-3">Internal</th><th className="px-5 py-3">Exam</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Grade</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {results.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3 font-medium">{r.subjectName}</td>
                        <td className="px-5 py-3 tabular-nums">{r.internalMarks ?? '—'}</td>
                        <td className="px-5 py-3 tabular-nums">{r.examMarks ?? '—'}</td>
                        <td className="px-5 py-3 tabular-nums font-medium">{r.totalMarks} / {r.maxMarks}</td>
                        <td className="px-5 py-3 font-bold text-emerald-700 dark:text-emerald-400">{r.grade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'progress':
        return (
          <div className="space-y-6">
            <SectionHeader title="Learning Progress" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatTile label="Attendance" value={`${attendancePct}%`} accent="emerald" />
              <StatTile label="Submissions Completed" value={`${submissions.length}/${assignments.length || 0}`} accent="indigo" />
              <StatTile label="Average Grade Score" value={`${avgMarksPct}%`} accent="violet" />
            </div>
            <Card className="p-6">
              {progressChartData.length === 0 ? (
                <EmptyState title="Progress chart pending" description="Once marks are published, your trend chart renders here." />
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={progressChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Bar dataKey="percentage" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>
        );

      case 'timetable':
        return (
          <div className="space-y-6">
            <SectionHeader title="Class Timetable" />
            {timetable.length === 0 ? (
              <EmptyState title="No timetable posted" description="Class timings published by Admin appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr><th className="px-5 py-3">Day</th><th className="px-5 py-3">Time</th><th className="px-5 py-3">Subject</th><th className="px-5 py-3">Faculty</th><th className="px-5 py-3">Room</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {timetable.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-medium">{t.day}</td>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{t.startTime} – {t.endTime}</td>
                        <td className="px-5 py-3">{t.subjectName}</td>
                        <td className="px-5 py-3 text-slate-500">{t.facultyName || '—'}</td>
                        <td className="px-5 py-3 text-slate-500">{t.room || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'live':
        return (
          <div className="space-y-6">
            <SectionHeader title="Live Classes" subtitle="Join scheduled Google Meet sessions directly." />
            {liveClasses.length === 0 ? (
              <EmptyState title="No live classes scheduled" description="Online class links posted by faculty appear here." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {liveClasses.map((lv) => (
                  <Card key={lv.id} className="p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{lv.subjectName} · {lv.scheduledAt}</p>
                      <h3 className="mt-1 font-display text-sm font-semibold">{lv.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">Faculty: {lv.facultyName}</p>
                    </div>
                    <a href={safeUrl(lv.meetUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 w-fit items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-700">
                      Join Google Meet <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'notifications':
        return <NotificationsListView />;

      case 'messages':
        return <MessagesView contacts={facultyContacts} />;

      case 'ai':
        return <AiWorkspace role="student" defaultTool="assistant" subjects={subjects} performanceSummary={perfSummaryText} />;

      case 'career':
        return <AiWorkspace role="student" defaultTool="career" subjects={subjects} performanceSummary={perfSummaryText} />;

      case 'certificates':
        return (
          <div className="space-y-6">
            <SectionHeader title="Certificates" subtitle="Verifiable institutional certificates issued to you." />
            {certificates.length === 0 ? (
              <EmptyState title="No certificates issued yet" description="Earned certificates from completed programs will appear here." />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {certificates.map((c) => (
                  <Card key={c.id} className="p-6 flex items-center justify-between gap-5">
                    <div>
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{c.issuedBy || 'Scholara College'}</p>
                      <h3 className="mt-1 font-display text-lg font-bold">{c.title}</h3>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Awarded to {c.studentName}</p>
                      <p className="mt-2 font-mono text-[11px] text-slate-500">{c.verificationCode} · {c.issueDate || formatShortDate(c.createdAt)}</p>
                      <div className="mt-4 flex flex-wrap items-center gap-2 no-print">
                        <Button variant="outline" size="sm" onClick={printReportPdf}>
                          <Printer className="h-3.5 w-3.5" /> Download / Print
                        </Button>
                        {c.storagePath && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={openingId === `cert:${c.id}`}
                            onClick={() =>
                              void handleOpenResource(`cert:${c.id}`, {
                                fileUrl: c.fileUrl,
                                storageBucket: c.storageBucket || SUPABASE_BUCKETS.certificates,
                                storagePath: c.storagePath,
                                fileName: c.fileName || `${c.title}.pdf`,
                                mode: 'download',
                              })
                            }
                          >
                            <Download className="h-3.5 w-3.5" /> {openingId === `cert:${c.id}` ? 'Preparing...' : 'Download File'}
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2">
                      <QRCodeSVG value={`scholara-cert:${c.verificationCode}`} size={76} />
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'profile':
        return <ProfileSettingsView />;

      default:
        return null;
    }
  };

  return (
    <DashboardShell roleTitle="Student Portal" groups={navGroups} activeId={active} onSelect={setActive}>
      {renderContent()}

      {/* Submit Assignment Modal */}
      <Modal open={submitAsg !== null} onClose={() => setSubmitAsg(null)} title="Submit Assignment" subtitle={submitAsg?.title}>
        <form onSubmit={handleAssignmentSubmit} className="space-y-4">
          <div>
            <Label>Written response</Label>
            <Textarea rows={5} value={subContent} onChange={(e) => setSubContent(e.target.value)} placeholder="Type your solution or notes..." required />
          </div>
          <div>
            <Label>Attach file (optional — up to 15 MB)</Label>
            <Input
              type="file"
              accept={MATERIAL_ACCEPT_ATTRIBUTE}
              disabled={submitting}
              onChange={(e) => setSubFile(e.target.files?.[0] || null)}
              className="pt-2"
            />
            {subFile && (
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                Selected: <strong>{subFile.name}</strong> ({formatFileSize(subFile.size)})
              </p>
            )}
          </div>
          {submitting && subProgress !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Uploading directly to private storage...</span>
                <span className="font-mono tabular-nums">{subProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${subProgress}%` }} />
              </div>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (subProgress !== null ? `Uploading (${subProgress}%)...` : 'Submitting...') : 'Submit assignment'}
          </Button>
        </form>
      </Modal>

      {/* Online Examination Runner Modal */}
      <Modal
        open={activeExam !== null}
        onClose={() => {}}
        title={activeExam?.title || 'Examination'}
        subtitle={`Time remaining: ${fmtTimer(secondsLeft)}`}
        maxWidth="max-w-3xl"
      >
        {activeExam && (
          <div className="space-y-5">
            {(activeExam.questions || []).map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {idx + 1}. {q.question} <span className="text-xs text-slate-500">({q.marks} marks)</span>
                </p>
                {q.type === 'descriptive' ? (
                  <Textarea
                    rows={3}
                    className="mt-3"
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Write your answer..."
                  />
                ) : (
                  <div className="mt-3 space-y-2">
                    {(q.options || (q.type === 'true_false' ? ['True', 'False'] : [])).map((opt) => (
                      <label key={opt} className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="radio"
                          name={q.id}
                          value={opt}
                          checked={answers[q.id] === opt}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className="accent-indigo-600"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div className="flex justify-end gap-3 pt-2">
              <Button onClick={() => void submitActiveExam()}>Submit examination</Button>
            </div>
          </div>
        )}
      </Modal>
      {/* Course Material Preview Modal */}
      <Modal
        open={previewMat !== null}
        onClose={() => {
          setPreviewMat(null);
          setPreviewUrl('');
          setPreviewError('');
        }}
        title={previewMat?.title || 'Document Preview'}
        subtitle={
          previewMat
            ? `${previewMat.subjectName || 'Subject'} · ${previewMat.fileName || previewMat.fileType.toUpperCase()}${
                previewMat.fileSize ?? previewMat.fileSizeBytes
                  ? ` · ${formatFileSize(previewMat.fileSize ?? previewMat.fileSizeBytes)}`
                  : ''
              }`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {previewMat && (
          <div className="space-y-4">
            {previewLoading ? (
              <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                Verifying enrollment and generating short-lived preview link...
              </div>
            ) : previewError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {previewError}
              </div>
            ) : previewUrl ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                {previewMat.fileType === 'image' || (previewMat.mimeType || '').startsWith('image/') ? (
                  <img
                    src={previewUrl}
                    alt={previewMat.title}
                    className="mx-auto max-h-[65vh] w-auto object-contain"
                  />
                ) : previewMat.fileType === 'video' || (previewMat.mimeType || '').startsWith('video/') ? (
                  <video src={previewUrl} controls className="max-h-[65vh] w-full bg-black" />
                ) : previewMat.fileType === 'audio' || (previewMat.mimeType || '').startsWith('audio/') ? (
                  <div className="p-8">
                    <audio src={previewUrl} controls className="w-full" />
                  </div>
                ) : (
                  <iframe
                    src={previewUrl}
                    title={previewMat.title}
                    className="h-[65vh] w-full bg-white"
                  />
                )}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                Published {formatShortDate(previewMat.updatedAt || previewMat.createdAt)}
                {previewMat.facultyName ? ` by ${previewMat.facultyName}` : ''} · Link expires in 5 minutes
              </p>
              <div className="flex items-center gap-2">
                {previewUrl && (
                  <a
                    href={safeUrl(previewUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Open in new tab <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <Button
                  size="sm"
                  onClick={() =>
                    void handleOpenResource(`${previewMat.id}:modal-dl`, {
                      fileUrl: previewMat.fileUrl,
                      storageBucket: previewMat.storageBucket,
                      bucketName: previewMat.bucketName,
                      storagePath: previewMat.storagePath,
                      fileName: previewMat.fileName || previewMat.title,
                      mode: 'download',
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
