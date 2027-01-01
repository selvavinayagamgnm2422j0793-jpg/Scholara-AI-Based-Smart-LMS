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
  updateDoc,
  where,
} from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { QRCodeSVG } from 'qrcode.react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  ClipboardList,
  ExternalLink,
  FilePlus2,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Plus,
  QrCode,
  Sparkles,
  UserCog,
  Users,
  Video,
  Award,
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
import { db, storage } from '../../lib/firebase';
import { callAiEndpoint } from '../../lib/api';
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
import { AnnouncementsFeed, MessagesView, ProfileSettingsView } from '../shared/SharedModules';
import { calculateGrade, formatShortDate, safeUrl, todayIso } from '../../lib/utils';
import type {
  Announcement,
  Assignment,
  AttendanceRecord,
  Enrollment,
  ExamQuestion,
  Examination,
  LiveClass,
  QuestionBankItem,
  ResultRecord,
  StudyMaterial,
  Subject,
  Submission,
  TimetableSlot,
} from '../../types/lms';

const navGroups: NavGroup[] = [
  {
    label: 'Teaching',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
      { id: 'classes', label: 'My Classes', icon: Users },
      { id: 'subjects', label: 'My Subjects', icon: BookOpen },
      { id: 'materials', label: 'Course Materials', icon: FileText },
      { id: 'attendance', label: 'Student Attendance', icon: CheckSquare },
    ],
  },
  {
    label: 'Assessment',
    items: [
      { id: 'assignments', label: 'Assignments', icon: FilePlus2 },
      { id: 'evaluation', label: 'Evaluate Submissions', icon: ClipboardList },
      { id: 'exams', label: 'Online Examinations', icon: GraduationCap },
      { id: 'qbank', label: 'Question Bank', icon: HelpCircle },
      { id: 'marks', label: 'Marks & Results', icon: Award },
      { id: 'performance', label: 'Student Performance', icon: BarChart3 },
    ],
  },
  {
    label: 'Schedule & Connect',
    items: [
      { id: 'timetable', label: 'Class Timetable', icon: Calendar },
      { id: 'live', label: 'Live Classes', icon: Video },
      { id: 'announcements', label: 'Announcements', icon: Megaphone },
      { id: 'messages', label: 'Messages', icon: MessageSquare },
    ],
  },
  {
    label: 'Intelligence & Account',
    items: [
      { id: 'ai', label: 'AI Teaching Assistant', icon: Sparkles },
      { id: 'profile', label: 'Profile Settings', icon: UserCog },
    ],
  },
];

export function FacultyPortal() {
  const { firebaseUser, profile, logAudit } = useAuth();
  const [active, setActive] = useState('overview');

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [qbank, setQbank] = useState<QuestionBankItem[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Modals & forms
  const [matOpen, setMatOpen] = useState(false);
  const [matForm, setMatForm] = useState({ title: '', description: '', subjectId: '', fileType: 'pdf' as StudyMaterial['fileType'], fileUrl: '' });
  const [matFile, setMatFile] = useState<File | null>(null);

  const [qrOpen, setQrOpen] = useState(false);
  const [attForm, setAttForm] = useState({ subjectId: '', studentId: '', date: todayIso(), status: 'present' as AttendanceRecord['status'], correctionNote: '' });

  const [asgOpen, setAsgOpen] = useState(false);
  const [asgForm, setAsgForm] = useState({ title: '', instructions: '', subjectId: '', dueDate: todayIso(), maxMarks: 100, allowLate: true });

  const [evalSub, setEvalSub] = useState<Submission | null>(null);
  const [evalForm, setEvalForm] = useState({ marks: 0, feedback: '' });
  const [aiDraftLoading, setAiDraftLoading] = useState(false);

  const [examOpen, setExamOpen] = useState(false);
  const [examForm, setExamForm] = useState({ title: '', subjectId: '', durationMinutes: 45, scheduledDate: todayIso(), deadline: todayIso(), randomizeQuestions: true });
  const [draftQuestions, setDraftQuestions] = useState<ExamQuestion[]>([]);
  const [qForm, setQForm] = useState({ type: 'mcq' as ExamQuestion['type'], question: '', optA: '', optB: '', optC: '', optD: '', correctAnswer: '', marks: 2 });

  const [qbOpen, setQbOpen] = useState(false);
  const [qbForm, setQbForm] = useState({ subjectId: '', type: 'mcq' as QuestionBankItem['type'], question: '', optA: '', optB: '', optC: '', optD: '', correctAnswer: '', marks: 2, difficulty: 'medium' as NonNullable<QuestionBankItem['difficulty']> });

  const [resOpen, setResOpen] = useState(false);
  const [resForm, setResForm] = useState({ studentId: '', subjectId: '', internalMarks: 25, examMarks: 60, maxMarks: 100, published: true });

  const [liveOpen, setLiveOpen] = useState(false);
  const [liveForm, setLiveForm] = useState({ title: '', subjectId: '', meetUrl: 'https://meet.google.com/', scheduledAt: '', durationMinutes: 60 });

  const [annOpen, setAnnOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: '', body: '', priority: 'normal' as NonNullable<Announcement['priority']> });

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

    const [subAll, enrAll, matAll, att, asg, subs, ex, qb, res, ttAll, lvAll, annAll] = await Promise.all([
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'subjects'), where('facultyId', '==', uid), limit(60)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'enrollments'), limit(150)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'studyMaterials'), where('facultyId', '==', uid), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyMaterial, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'attendance'), where('facultyId', '==', uid), limit(200)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'assignments'), where('facultyId', '==', uid), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assignment, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'submissions'), where('facultyId', '==', uid), limit(150)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Submission, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'examinations'), where('facultyId', '==', uid), limit(80)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Examination, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'questionBank'), where('facultyId', '==', uid), limit(150)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuestionBankItem, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'results'), where('facultyId', '==', uid), limit(150)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ResultRecord, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'timetables'), where('facultyId', '==', uid), limit(80)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TimetableSlot, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'liveClasses'), where('facultyId', '==', uid), limit(60)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveClass, 'id'>) }));
      }),
      safe(async () => {
        const snap = await getDocs(query(collection(db, 'announcements'), where('audience', 'in', ['all', 'faculty']), limit(40)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }));
      }),
    ]);

    setSubjects(subAll);
    setEnrollments(enrAll);
    setMaterials(matAll);
    setAttendance(att);
    setAssignments(asg);
    setSubmissions(subs);
    setExams(ex);
    setQbank(qb);
    setResults(res);
    setTimetable(ttAll);
    setLiveClasses(lvAll);
    setAnnouncements(annAll);
  }, [uid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Only show students enrolled in faculty's assigned courses
  const myCourseIds = new Set(subjects.map((s) => s.courseId));
  const assignedStudents = Array.from(
    new Map(
      enrollments
        .filter((e) => myCourseIds.size === 0 || myCourseIds.has(e.courseId))
        .map((e) => [e.studentId, e])
    ).values()
  );

  const attendancePct = attendance.length
    ? Math.round((attendance.filter((a) => a.status === 'present').length / attendance.length) * 100)
    : 0;
  const pendingSubs = submissions.filter((s) => s.status === 'submitted');

  const perfChartData = subjects.map((s) => {
    const subResults = results.filter((r) => r.subjectId === s.id);
    const avg = subResults.length
      ? Math.round(
          (subResults.reduce((acc, r) => acc + (r.maxMarks ? r.totalMarks / r.maxMarks : 0), 0) /
            subResults.length) *
            100
        )
      : 0;
    return { name: s.code, average: avg };
  });

  // Upload material
  const handleAddMaterial = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === matForm.subjectId);
    if (!sub || !profile) return;
    try {
      let finalUrl = matForm.fileUrl.trim();
      let fileName = '';
      if (matFile) {
        const ref = storageRef(storage, `materials/${uid}/${Date.now()}_${matFile.name}`);
        await uploadBytes(ref, matFile);
        finalUrl = await getDownloadURL(ref);
        fileName = matFile.name;
      }
      if (!finalUrl.startsWith('https://') && !finalUrl.startsWith('http://')) {
        toast.error('Please upload a file or provide a valid https:// link.');
        return;
      }
      await addDoc(collection(db, 'studyMaterials'), {
        title: matForm.title.trim(),
        description: matForm.description.trim(),
        fileType: matForm.fileType,
        fileUrl: finalUrl,
        fileName,
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        facultyId: uid,
        facultyName: profile.displayName,
        createdAt: serverTimestamp(),
      });
      toast.success('Material uploaded.');
      setMatForm({ title: '', description: '', subjectId: '', fileType: 'pdf', fileUrl: '' });
      setMatFile(null);
      setMatOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add material.');
    }
  };

  // Mark attendance
  const handleMarkAttendance = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === attForm.subjectId);
    const stu = assignedStudents.find((s) => s.studentId === attForm.studentId);
    if (!sub || !stu) return;
    try {
      await addDoc(collection(db, 'attendance'), {
        studentId: stu.studentId,
        studentName: stu.studentName,
        facultyId: uid,
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        date: attForm.date,
        status: attForm.status,
        method: 'manual',
        correctionNote: attForm.correctionNote.trim(),
        createdAt: serverTimestamp(),
      });
      if (attForm.status === 'absent') {
        await addDoc(collection(db, 'notifications'), {
          userId: stu.studentId,
          title: 'Attendance Update',
          body: `Marked absent in ${sub.name} on ${attForm.date}.`,
          category: 'attendance',
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await logAudit('MARK_ATTENDANCE', stu.studentName, `${sub.code} · ${attForm.date} · ${attForm.status}`);
      toast.success('Attendance recorded.');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to record attendance.');
    }
  };

  // Create assignment
  const handleAddAssignment = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === asgForm.subjectId);
    if (!sub || !profile) return;
    try {
      await addDoc(collection(db, 'assignments'), {
        title: asgForm.title.trim(),
        instructions: asgForm.instructions.trim(),
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        facultyId: uid,
        facultyName: profile.displayName,
        dueDate: asgForm.dueDate,
        maxMarks: Number(asgForm.maxMarks),
        allowLate: asgForm.allowLate,
        status: 'published',
        createdAt: serverTimestamp(),
      });
      toast.success('Assignment published.');
      setAsgOpen(false);
      setAsgForm({ title: '', instructions: '', subjectId: '', dueDate: todayIso(), maxMarks: 100, allowLate: true });
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to publish assignment.');
    }
  };

  // AI Draft Feedback for faculty review
  const handleGenerateAiFeedback = async () => {
    if (!evalSub) return;
    setAiDraftLoading(true);
    try {
      const res = await callAiEndpoint<{ text: string }>('/api/ai/feedback', {
        assignmentTitle: evalSub.assignmentTitle || 'Assignment',
        submissionText: evalSub.content || evalSub.fileName || 'No text body attached.',
        maxMarks: evalSub.maxMarks || 100,
        language: profile?.preferredLanguage || 'en',
      });
      setEvalForm((f) => ({ ...f, feedback: res.text }));
      toast.success('AI draft feedback generated for your review.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI feedback failed.');
    } finally {
      setAiDraftLoading(false);
    }
  };

  const handleSaveEvaluation = async (e: FormEvent) => {
    e.preventDefault();
    if (!evalSub) return;
    try {
      await updateDoc(doc(db, 'submissions', evalSub.id), {
        status: 'graded',
        marks: Number(evalForm.marks),
        maxMarks: evalSub.maxMarks || 100,
        feedback: evalForm.feedback.trim(),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        userId: evalSub.studentId,
        title: 'Assignment Graded',
        body: `Your submission for "${evalSub.assignmentTitle || 'Assignment'}" received ${evalForm.marks}/${evalSub.maxMarks || 100}.`,
        category: 'feedback',
        read: false,
        createdAt: serverTimestamp(),
      });
      toast.success('Evaluation published.');
      setEvalSub(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save evaluation.');
    }
  };

  // Exam Builder
  const addDraftQuestion = () => {
    if (!qForm.question.trim()) return;
    const options =
      qForm.type === 'mcq'
        ? [qForm.optA, qForm.optB, qForm.optC, qForm.optD].filter(Boolean)
        : qForm.type === 'true_false'
          ? ['True', 'False']
          : [];
    setDraftQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${prev.length}`,
        type: qForm.type,
        question: qForm.question.trim(),
        options,
        correctAnswer: qForm.correctAnswer.trim(),
        marks: Number(qForm.marks) || 2,
      },
    ]);
    setQForm({ type: 'mcq', question: '', optA: '', optB: '', optC: '', optD: '', correctAnswer: '', marks: 2 });
  };

  const handleCreateExam = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === examForm.subjectId);
    if (!sub || draftQuestions.length === 0) {
      toast.error('Select a subject and add at least one question.');
      return;
    }
    const totalMarks = draftQuestions.reduce((acc, q) => acc + q.marks, 0);
    try {
      await addDoc(collection(db, 'examinations'), {
        title: examForm.title.trim(),
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        facultyId: uid,
        durationMinutes: Number(examForm.durationMinutes),
        totalMarks,
        scheduledDate: examForm.scheduledDate,
        deadline: examForm.deadline,
        randomizeQuestions: examForm.randomizeQuestions,
        status: 'published',
        questions: draftQuestions,
        createdAt: serverTimestamp(),
      });
      toast.success('Examination published.');
      setDraftQuestions([]);
      setExamOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create exam.');
    }
  };

  const handleAddQuestionBank = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === qbForm.subjectId);
    if (!sub) return;
    const options =
      qbForm.type === 'mcq'
        ? [qbForm.optA, qbForm.optB, qbForm.optC, qbForm.optD].filter(Boolean)
        : qbForm.type === 'true_false'
          ? ['True', 'False']
          : [];
    try {
      await addDoc(collection(db, 'questionBank'), {
        subjectId: sub.id,
        subjectName: sub.name,
        facultyId: uid,
        type: qbForm.type,
        question: qbForm.question.trim(),
        options,
        correctAnswer: qbForm.correctAnswer.trim(),
        marks: Number(qbForm.marks),
        difficulty: qbForm.difficulty,
        createdAt: serverTimestamp(),
      });
      toast.success('Question added to bank.');
      setQbOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add question.');
    }
  };

  const handlePublishResult = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === resForm.subjectId);
    const stu = assignedStudents.find((s) => s.studentId === resForm.studentId);
    if (!sub || !stu) return;
    const total = Number(resForm.internalMarks) + Number(resForm.examMarks);
    const max = Number(resForm.maxMarks) || 100;
    const grade = calculateGrade(total, max);
    try {
      await addDoc(collection(db, 'results'), {
        studentId: stu.studentId,
        studentName: stu.studentName,
        facultyId: uid,
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        semesterName: stu.semesterName || sub.semesterName || '',
        internalMarks: Number(resForm.internalMarks),
        examMarks: Number(resForm.examMarks),
        totalMarks: total,
        maxMarks: max,
        grade,
        published: resForm.published,
        createdAt: serverTimestamp(),
      });
      if (resForm.published) {
        await addDoc(collection(db, 'notifications'), {
          userId: stu.studentId,
          title: 'Result Published',
          body: `${sub.name}: ${total}/${max} (Grade ${grade}).`,
          category: 'result',
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      toast.success('Result saved.');
      setResOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to publish result.');
    }
  };

  const handleCreateLiveClass = async (e: FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === liveForm.subjectId);
    if (!sub || !profile) return;
    if (!liveForm.meetUrl.startsWith('https://')) {
      toast.error('Please enter a valid https:// Google Meet URL.');
      return;
    }
    try {
      await addDoc(collection(db, 'liveClasses'), {
        title: liveForm.title.trim(),
        subjectId: sub.id,
        subjectName: sub.name,
        courseId: sub.courseId,
        facultyId: uid,
        facultyName: profile.displayName,
        meetUrl: liveForm.meetUrl.trim(),
        scheduledAt: liveForm.scheduledAt,
        durationMinutes: Number(liveForm.durationMinutes),
        status: 'scheduled',
        createdAt: serverTimestamp(),
      });
      toast.success('Live class scheduled.');
      setLiveOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to schedule live class.');
    }
  };

  const handleAddAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await addDoc(collection(db, 'announcements'), {
        title: annForm.title.trim(),
        body: annForm.body.trim(),
        audience: 'student',
        priority: annForm.priority,
        authorId: uid,
        authorName: profile.displayName,
        authorRole: 'faculty',
        createdAt: serverTimestamp(),
      });
      toast.success('Announcement sent to students.');
      setAnnOpen(false);
      setAnnForm({ title: '', body: '', priority: 'normal' });
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to post announcement.');
    }
  };

  const perfSummaryText = subjects
    .map((s) => {
      const subRes = results.filter((r) => r.subjectId === s.id);
      const avg = subRes.length
        ? Math.round(
            (subRes.reduce((a, r) => a + (r.maxMarks ? r.totalMarks / r.maxMarks : 0), 0) /
              subRes.length) *
              100
          )
        : 0;
      return `${s.code} (${s.name}): ${subRes.length} graded results, average ${avg}%`;
    })
    .join('\n');

  const renderContent = () => {
    switch (active) {
      case 'overview':
        return (
          <div className="space-y-6">
            <SectionHeader
              title={`Welcome, ${profile?.displayName || 'Faculty'}`}
              subtitle="Manage your assigned courses, daily attendance, coursework, exams, and AI teaching workflows."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile label="Assigned Subjects" value={subjects.length} accent="indigo" />
              <StatTile label="Assigned Students" value={assignedStudents.length} accent="violet" />
              <StatTile label="Pending Evaluations" value={pendingSubs.length} accent="amber" />
              <StatTile label="Class Attendance Rate" value={`${attendancePct}%`} accent="emerald" />
            </div>
            <Card className="p-6">
              <h3 className="font-display text-sm font-semibold mb-4">Subject performance average (%)</h3>
              {perfChartData.length === 0 ? (
                <EmptyState title="No subject results yet" description="Subjects assigned to you by the Admin and published results will appear here." />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={perfChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Bar dataKey="average" fill="#7C3AED" radius={[6, 6, 0, 0]} name="Average %" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>
        );

      case 'classes':
        return (
          <div className="space-y-6">
            <SectionHeader title="My Classes" subtitle="Students enrolled in your assigned courses." />
            {assignedStudents.length === 0 ? (
              <EmptyState title="No students enrolled yet" description="Students enrolled by the Administrator into your assigned courses appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Roll / ID</th>
                      <th className="px-5 py-3">Course</th>
                      <th className="px-5 py-3">Semester</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {assignedStudents.map((e) => (
                      <tr key={e.id}>
                        <td className="px-5 py-3 font-medium">{e.studentName}</td>
                        <td className="px-5 py-3 font-mono text-xs">{e.identifier || '—'}</td>
                        <td className="px-5 py-3">{e.courseName || '—'}</td>
                        <td className="px-5 py-3 text-slate-500">{e.semesterName || '—'}</td>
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
            <SectionHeader title="My Subjects" subtitle="Subjects assigned to your faculty account by the Admin." />
            {subjects.length === 0 ? (
              <EmptyState title="No subjects assigned yet" description="Ask your college Administrator to assign subjects to your account." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {subjects.map((s) => (
                  <Card key={s.id} className="p-5">
                    <p className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{s.code}</p>
                    <h3 className="mt-1 font-display text-base font-semibold">{s.name}</h3>
                    <p className="mt-2 text-xs text-slate-500">{s.courseName || '—'} · {s.semesterName || '—'} · {s.credits} credits</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'materials':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Course Materials"
              subtitle="Upload PDF, Word, PowerPoint, images, videos, or share curated HTTPS links."
              action={<Button size="sm" onClick={() => setMatOpen(true)}><Plus className="h-4 w-4" />Upload material</Button>}
            />
            {materials.length === 0 ? (
              <EmptyState title="No materials uploaded" description="Share lecture slides, notes, or videos with your students." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {materials.map((m) => (
                  <Card key={m.id} className="p-5 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-medium text-violet-600 dark:text-violet-400 uppercase">{m.fileType} · {m.subjectName}</p>
                      <h3 className="mt-1.5 font-display text-sm font-semibold">{m.title}</h3>
                      {m.description && <p className="mt-1 text-xs text-slate-500">{m.description}</p>}
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <a href={safeUrl(m.fileUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                        Open resource <ExternalLink className="h-3 w-3" />
                      </a>
                      <button type="button" onClick={async () => { await deleteDoc(doc(db, 'studyMaterials', m.id)); await loadAll(); }} className="text-xs text-rose-600 hover:underline cursor-pointer">Delete</button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'attendance':
        return (
          <div className="space-y-6">
            <SectionHeader
              title="Student Attendance"
              subtitle="Mark daily subject-wise attendance or display a session QR code."
              action={<Button variant="outline" size="sm" onClick={() => setQrOpen(true)}><QrCode className="h-4 w-4" />Session QR</Button>}
            />
            <Card className="p-6">
              <form onSubmit={handleMarkAttendance} className="grid grid-cols-1 gap-4 md:grid-cols-5 md:items-end">
                <div>
                  <Label>Subject</Label>
                  <Select value={attForm.subjectId} onChange={(e) => setAttForm((f) => ({ ...f, subjectId: e.target.value }))} required>
                    <option value="">Select subject</option>
                    {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Student</Label>
                  <Select value={attForm.studentId} onChange={(e) => setAttForm((f) => ({ ...f, studentId: e.target.value }))} required>
                    <option value="">Select student</option>
                    {assignedStudents.map((s) => <option key={s.studentId} value={s.studentId}>{s.studentName}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Date</Label>
                  <Input type="date" value={attForm.date} onChange={(e) => setAttForm((f) => ({ ...f, date: e.target.value }))} required />
                </div>
                <div>
                  <Label>Status</Label>
                  <Select value={attForm.status} onChange={(e) => setAttForm((f) => ({ ...f, status: e.target.value as AttendanceRecord['status'] }))}>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="leave">On Leave</option>
                  </Select>
                </div>
                <Button type="submit">Record</Button>
              </form>
            </Card>
            {attendance.length > 0 && (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendance.slice(0, 60).map((a) => (
                      <tr key={a.id}>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{a.date}</td>
                        <td className="px-5 py-3">{a.studentName}</td>
                        <td className="px-5 py-3">{a.subjectName}</td>
                        <td className="px-5 py-3"><StatusText tone={a.status === 'present' ? 'emerald' : a.status === 'leave' ? 'amber' : 'rose'}>{a.status}</StatusText></td>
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
            <SectionHeader title="Assignment Management" action={<Button size="sm" onClick={() => setAsgOpen(true)}><Plus className="h-4 w-4" />Create assignment</Button>} />
            {assignments.length === 0 ? (
              <EmptyState title="No assignments published" description="Create assignments with deadlines and max marks." />
            ) : (
              <div className="space-y-3">
                {assignments.map((a) => (
                  <Card key={a.id} className="p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-display text-sm font-semibold">{a.title}</h3>
                      <p className="text-xs text-slate-500">{a.subjectName} · Due {a.dueDate} · Max {a.maxMarks} marks</p>
                      {a.instructions && <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{a.instructions}</p>}
                    </div>
                    <StatusText tone="emerald">{a.status}</StatusText>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'evaluation':
        return (
          <div className="space-y-6">
            <SectionHeader title="Assignment Evaluation" subtitle="Review submissions and optionally generate AI draft feedback before publishing." />
            {submissions.length === 0 ? (
              <EmptyState title="No student submissions yet" description="Submitted assignments will appear here for evaluation." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Assignment</th>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Marks</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {submissions.map((s) => (
                      <tr key={s.id}>
                        <td className="px-5 py-3 font-medium">{s.assignmentTitle || s.assignmentId}</td>
                        <td className="px-5 py-3">{s.studentName || s.studentId}</td>
                        <td className="px-5 py-3"><StatusText tone={s.status === 'graded' ? 'emerald' : 'amber'}>{s.status}</StatusText></td>
                        <td className="px-5 py-3 tabular-nums">{s.marks !== undefined ? `${s.marks} / ${s.maxMarks || 100}` : '—'}</td>
                        <td className="px-5 py-3 text-right">
                          <Button size="sm" variant="outline" onClick={() => { setEvalSub(s); setEvalForm({ marks: s.marks || 0, feedback: s.feedback || '' }); }}>
                            Evaluate
                          </Button>
                        </td>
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
            <SectionHeader title="Online Examinations" action={<Button size="sm" onClick={() => setExamOpen(true)}><Plus className="h-4 w-4" />Create exam</Button>} />
            {exams.length === 0 ? (
              <EmptyState title="No examinations created" description="Build timed MCQ, True/False, and descriptive exams." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {exams.map((ex) => (
                  <Card key={ex.id} className="p-5">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-display text-sm font-semibold">{ex.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">{ex.subjectName} · {ex.durationMinutes} min · {ex.totalMarks} marks · {(ex.questions || []).length} questions</p>
                      </div>
                      <StatusText tone="emerald">{ex.status}</StatusText>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Scheduled: {ex.scheduledDate || '—'} · Deadline: {ex.deadline || '—'}</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'qbank':
        return (
          <div className="space-y-6">
            <SectionHeader title="Question Bank" subtitle="Review manually authored and AI-generated questions." action={<Button size="sm" onClick={() => setQbOpen(true)}><Plus className="h-4 w-4" />Add question</Button>} />
            {qbank.length === 0 ? (
              <EmptyState title="Question bank is empty" description="Add questions manually or save drafts from the AI Quiz Generator." />
            ) : (
              <div className="space-y-3">
                {qbank.map((q) => (
                  <Card key={q.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">{q.question}</p>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">{q.marks}m · {q.difficulty}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{q.subjectName} · {q.type}</p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'marks':
        return (
          <div className="space-y-6">
            <SectionHeader title="Marks Management" subtitle="Publish verified internal and exam marks with automatic grade calculation." action={<Button size="sm" onClick={() => setResOpen(true)}><Plus className="h-4 w-4" />Publish marks</Button>} />
            {results.length === 0 ? (
              <EmptyState title="No marks recorded yet" description="Publish verified student results here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Internal / Exam</th>
                      <th className="px-5 py-3">Total</th>
                      <th className="px-5 py-3">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {results.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3 font-medium">{r.studentName}</td>
                        <td className="px-5 py-3">{r.subjectName}</td>
                        <td className="px-5 py-3 tabular-nums text-xs text-slate-500">{r.internalMarks || 0} + {r.examMarks || 0}</td>
                        <td className="px-5 py-3 tabular-nums">{r.totalMarks} / {r.maxMarks}</td>
                        <td className="px-5 py-3 font-semibold">{r.grade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        );

      case 'performance':
        return (
          <div className="space-y-6">
            <SectionHeader title="Student Performance Analytics" />
            <Card className="p-6">
              {perfChartData.length === 0 ? (
                <EmptyState title="No analytics yet" description="Publish marks to view cohort averages by subject." />
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={perfChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Bar dataKey="average" fill="#4F46E5" radius={[6, 6, 0, 0]} name="Average %" />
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
              <EmptyState title="No classes scheduled" description="Timetable slots assigned by your Administrator appear here." />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr><th className="px-5 py-3">Day</th><th className="px-5 py-3">Time</th><th className="px-5 py-3">Subject</th><th className="px-5 py-3">Room</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {timetable.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-medium">{t.day}</td>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums">{t.startTime} – {t.endTime}</td>
                        <td className="px-5 py-3">{t.subjectName}</td>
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
            <SectionHeader title="Live Classes (Google Meet)" action={<Button size="sm" onClick={() => setLiveOpen(true)}><Plus className="h-4 w-4" />Schedule session</Button>} />
            {liveClasses.length === 0 ? (
              <EmptyState title="No live classes scheduled" description="Add a Google Meet session link for your students." />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {liveClasses.map((lv) => (
                  <Card key={lv.id} className="p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{lv.subjectName} · {lv.scheduledAt}</p>
                      <h3 className="mt-1 font-display text-sm font-semibold">{lv.title}</h3>
                    </div>
                    <a href={safeUrl(lv.meetUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 w-fit items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-700">
                      Open Google Meet <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );

      case 'announcements':
        return (
          <div className="space-y-6">
            <SectionHeader title="Announcements" action={<Button size="sm" onClick={() => setAnnOpen(true)}><Plus className="h-4 w-4" />Post to students</Button>} />
            <AnnouncementsFeed items={announcements} />
          </div>
        );

      case 'messages':
        return (
          <MessagesView
            contacts={assignedStudents.map((s) => ({
              id: s.studentId,
              name: s.studentName,
              roleLabel: s.identifier || 'Student',
            }))}
          />
        );

      case 'ai':
        return <AiWorkspace role="faculty" defaultTool="assistant" subjects={subjects} performanceSummary={perfSummaryText} />;

      case 'profile':
        return <ProfileSettingsView />;

      default:
        return null;
    }
  };

  return (
    <DashboardShell roleTitle="Staff Dashboard" groups={navGroups} activeId={active} onSelect={setActive}>
      {renderContent()}

      {/* Upload Material Modal */}
      <Modal open={matOpen} onClose={() => setMatOpen(false)} title="Upload Course Material">
        <form onSubmit={handleAddMaterial} className="space-y-4">
          <Select value={matForm.subjectId} onChange={(e) => setMatForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <Input placeholder="Material title" value={matForm.title} onChange={(e) => setMatForm((f) => ({ ...f, title: e.target.value }))} required />
          <Select value={matForm.fileType} onChange={(e) => setMatForm((f) => ({ ...f, fileType: e.target.value as StudyMaterial['fileType'] }))}>
            <option value="pdf">PDF</option>
            <option value="doc">Word Document</option>
            <option value="ppt">PowerPoint</option>
            <option value="image">Image</option>
            <option value="video">Video</option>
            <option value="link">External Link</option>
          </Select>
          <Textarea rows={2} placeholder="Brief description" value={matForm.description} onChange={(e) => setMatForm((f) => ({ ...f, description: e.target.value }))} />
          <div>
            <Label>Upload file (optional — up to 25MB)</Label>
            <Input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.mp4" onChange={(e) => setMatFile(e.target.files?.[0] || null)} className="pt-2" />
          </div>
          <Input placeholder="Or paste https:// resource link" value={matForm.fileUrl} onChange={(e) => setMatForm((f) => ({ ...f, fileUrl: e.target.value }))} />
          <Button type="submit" className="w-full">Publish material</Button>
        </form>
      </Modal>

      {/* QR Code Attendance Modal */}
      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title="Session Attendance QR Code" subtitle="Display in class for fast check-in verification.">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <QRCodeSVG value={`scholara-att:${uid}:${todayIso()}`} size={200} />
          </div>
          <p className="font-mono text-xs text-slate-500">Session Date: {todayIso()}</p>
        </div>
      </Modal>

      {/* Assignment Modal */}
      <Modal open={asgOpen} onClose={() => setAsgOpen(false)} title="Create Assignment">
        <form onSubmit={handleAddAssignment} className="space-y-4">
          <Select value={asgForm.subjectId} onChange={(e) => setAsgForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <Input placeholder="Assignment title" value={asgForm.title} onChange={(e) => setAsgForm((f) => ({ ...f, title: e.target.value }))} required />
          <Textarea rows={4} placeholder="Instructions & rubric" value={asgForm.instructions} onChange={(e) => setAsgForm((f) => ({ ...f, instructions: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Due date</Label><Input type="date" value={asgForm.dueDate} onChange={(e) => setAsgForm((f) => ({ ...f, dueDate: e.target.value }))} required /></div>
            <div><Label>Max marks</Label><Input type="number" min={1} max={1000} value={asgForm.maxMarks} onChange={(e) => setAsgForm((f) => ({ ...f, maxMarks: Number(e.target.value) }))} required /></div>
          </div>
          <Button type="submit" className="w-full">Publish assignment</Button>
        </form>
      </Modal>

      {/* Evaluation Modal */}
      <Modal open={evalSub !== null} onClose={() => setEvalSub(null)} title="Evaluate Submission" subtitle={evalSub ? `${evalSub.studentName} · ${evalSub.assignmentTitle}` : ''} maxWidth="max-w-2xl">
        {evalSub && (
          <form onSubmit={handleSaveEvaluation} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-900/60">
              <p className="text-xs font-medium text-slate-500 mb-1">Student submission ({formatShortDate(evalSub.createdAt)})</p>
              <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{evalSub.content || 'See attached file.'}</p>
              {evalSub.fileUrl && (
                <a href={safeUrl(evalSub.fileUrl)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
                  Open attachment <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div className="flex items-center justify-between">
              <Label className="mb-0">Feedback (review AI draft before publishing)</Label>
              <Button type="button" size="sm" variant="secondary" disabled={aiDraftLoading} onClick={() => void handleGenerateAiFeedback()}>
                <Sparkles className="h-3.5 w-3.5" />
                {aiDraftLoading ? 'Drafting...' : 'Draft with AI'}
              </Button>
            </div>
            <Textarea rows={5} value={evalForm.feedback} onChange={(e) => setEvalForm((f) => ({ ...f, feedback: e.target.value }))} placeholder="Enter constructive feedback..." />
            <div>
              <Label>Marks (out of {evalSub.maxMarks || 100})</Label>
              <Input type="number" min={0} max={evalSub.maxMarks || 100} value={evalForm.marks} onChange={(e) => setEvalForm((f) => ({ ...f, marks: Number(e.target.value) }))} required />
            </div>
            <Button type="submit" className="w-full">Publish evaluation</Button>
          </form>
        )}
      </Modal>

      {/* Exam Builder Modal */}
      <Modal open={examOpen} onClose={() => setExamOpen(false)} title="Create Online Examination" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select value={examForm.subjectId} onChange={(e) => setExamForm((f) => ({ ...f, subjectId: e.target.value }))} required>
              <option value="">Select subject</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </Select>
            <Input placeholder="Exam title" value={examForm.title} onChange={(e) => setExamForm((f) => ({ ...f, title: e.target.value }))} required />
            <div><Label>Duration (minutes)</Label><Input type="number" min={5} max={300} value={examForm.durationMinutes} onChange={(e) => setExamForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))} /></div>
            <div><Label>Deadline date</Label><Input type="date" value={examForm.deadline} onChange={(e) => setExamForm((f) => ({ ...f, deadline: e.target.value }))} /></div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-3 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Add question ({draftQuestions.length} added)</p>
            <div className="grid grid-cols-2 gap-3">
              <Select value={qForm.type} onChange={(e) => setQForm((f) => ({ ...f, type: e.target.value as ExamQuestion['type'] }))}>
                <option value="mcq">Multiple Choice</option>
                <option value="true_false">True / False</option>
                <option value="descriptive">Descriptive</option>
              </Select>
              <Input type="number" min={1} max={100} placeholder="Marks" value={qForm.marks} onChange={(e) => setQForm((f) => ({ ...f, marks: Number(e.target.value) }))} />
            </div>
            <Input placeholder="Question text" value={qForm.question} onChange={(e) => setQForm((f) => ({ ...f, question: e.target.value }))} />
            {qForm.type === 'mcq' && (
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Option A" value={qForm.optA} onChange={(e) => setQForm((f) => ({ ...f, optA: e.target.value }))} />
                <Input placeholder="Option B" value={qForm.optB} onChange={(e) => setQForm((f) => ({ ...f, optB: e.target.value }))} />
                <Input placeholder="Option C" value={qForm.optC} onChange={(e) => setQForm((f) => ({ ...f, optC: e.target.value }))} />
                <Input placeholder="Option D" value={qForm.optD} onChange={(e) => setQForm((f) => ({ ...f, optD: e.target.value }))} />
              </div>
            )}
            {qForm.type !== 'descriptive' && (
              <Input placeholder={qForm.type === 'true_false' ? 'Correct answer (True or False)' : 'Exact matching correct option text'} value={qForm.correctAnswer} onChange={(e) => setQForm((f) => ({ ...f, correctAnswer: e.target.value }))} />
            )}
            <Button type="button" variant="outline" size="sm" onClick={addDraftQuestion}>Add to exam</Button>
          </div>

          <Button type="submit" className="w-full">Publish examination</Button>
        </form>
      </Modal>

      {/* Question Bank Modal */}
      <Modal open={qbOpen} onClose={() => setQbOpen(false)} title="Add Question to Bank">
        <form onSubmit={handleAddQuestionBank} className="space-y-4">
          <Select value={qbForm.subjectId} onChange={(e) => setQbForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Select value={qbForm.type} onChange={(e) => setQbForm((f) => ({ ...f, type: e.target.value as QuestionBankItem['type'] }))}>
              <option value="mcq">MCQ</option>
              <option value="true_false">True / False</option>
              <option value="descriptive">Descriptive</option>
            </Select>
            <Select value={qbForm.difficulty} onChange={(e) => setQbForm((f) => ({ ...f, difficulty: e.target.value as NonNullable<QuestionBankItem['difficulty']> }))}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
          </div>
          <Textarea rows={3} placeholder="Question prompt" value={qbForm.question} onChange={(e) => setQbForm((f) => ({ ...f, question: e.target.value }))} required />
          <Input placeholder="Correct answer / rubric note" value={qbForm.correctAnswer} onChange={(e) => setQbForm((f) => ({ ...f, correctAnswer: e.target.value }))} />
          <Button type="submit" className="w-full">Save question</Button>
        </form>
      </Modal>

      {/* Publish Result Modal */}
      <Modal open={resOpen} onClose={() => setResOpen(false)} title="Publish Student Marks">
        <form onSubmit={handlePublishResult} className="space-y-4">
          <Select value={resForm.subjectId} onChange={(e) => setResForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <Select value={resForm.studentId} onChange={(e) => setResForm((f) => ({ ...f, studentId: e.target.value }))} required>
            <option value="">Select student</option>
            {assignedStudents.map((s) => <option key={s.studentId} value={s.studentId}>{s.studentName}</option>)}
          </Select>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Internal</Label><Input type="number" min={0} value={resForm.internalMarks} onChange={(e) => setResForm((f) => ({ ...f, internalMarks: Number(e.target.value) }))} /></div>
            <div><Label>Exam</Label><Input type="number" min={0} value={resForm.examMarks} onChange={(e) => setResForm((f) => ({ ...f, examMarks: Number(e.target.value) }))} /></div>
            <div><Label>Max</Label><Input type="number" min={1} value={resForm.maxMarks} onChange={(e) => setResForm((f) => ({ ...f, maxMarks: Number(e.target.value) }))} /></div>
          </div>
          <Button type="submit" className="w-full">Publish marks &amp; grade</Button>
        </form>
      </Modal>

      {/* Live Class Modal */}
      <Modal open={liveOpen} onClose={() => setLiveOpen(false)} title="Schedule Google Meet Class">
        <form onSubmit={handleCreateLiveClass} className="space-y-4">
          <Select value={liveForm.subjectId} onChange={(e) => setLiveForm((f) => ({ ...f, subjectId: e.target.value }))} required>
            <option value="">Select subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </Select>
          <Input placeholder="Session title" value={liveForm.title} onChange={(e) => setLiveForm((f) => ({ ...f, title: e.target.value }))} required />
          <Input placeholder="https://meet.google.com/xxx-xxxx-xxx" value={liveForm.meetUrl} onChange={(e) => setLiveForm((f) => ({ ...f, meetUrl: e.target.value }))} required />
          <Input type="datetime-local" value={liveForm.scheduledAt} onChange={(e) => setLiveForm((f) => ({ ...f, scheduledAt: e.target.value }))} required />
          <Button type="submit" className="w-full">Schedule live class</Button>
        </form>
      </Modal>

      {/* Faculty Announcement Modal */}
      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Post Student Announcement">
        <form onSubmit={handleAddAnnouncement} className="space-y-4">
          <Input placeholder="Title" value={annForm.title} onChange={(e) => setAnnForm((f) => ({ ...f, title: e.target.value }))} required />
          <Textarea rows={4} placeholder="Message for students..." value={annForm.body} onChange={(e) => setAnnForm((f) => ({ ...f, body: e.target.value }))} required />
          <Select value={annForm.priority} onChange={(e) => setAnnForm((f) => ({ ...f, priority: e.target.value as NonNullable<Announcement['priority']> }))}>
            <option value="normal">Normal</option>
            <option value="important">Important</option>
            <option value="urgent">Urgent</option>
          </Select>
          <Button type="submit" className="w-full">Publish</Button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
