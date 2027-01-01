export type UserRole = 'admin' | 'staff' | 'faculty' | 'student';
export type UserStatus = 'active' | 'inactive';
export type LanguageCode = 'en' | 'ta';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  departmentId?: string;
  departmentName?: string;
  courseName?: string;
  academicYear?: string;
  collegeName?: string;
  designation?: string;
  assignedSubjects?: string[];
  identifier?: string;
  phone?: string;
  semester?: string;
  bio?: string;
  preferredLanguage?: LanguageCode;
  photoBucket?: string;
  photoPath?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthorizedUser {
  id: string;
  email: string;
  displayName: string;
  role: 'staff' | 'faculty' | 'student';
  departmentId?: string;
  departmentName?: string;
  identifier?: string;
  phone?: string;
  designation?: string;
  assignedSubjects?: string[];
  semester?: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  hodName?: string;
  description?: string;
  createdAt?: unknown;
}

export interface Course {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  departmentName?: string;
  durationYears?: number;
  credits?: number;
  status: 'active' | 'archived';
  description?: string;
  createdAt?: unknown;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  courseId: string;
  courseName?: string;
  departmentId?: string;
  semesterName?: string;
  credits: number;
  facultyId?: string;
  facultyName?: string;
  createdAt?: unknown;
}

export interface Semester {
  id: string;
  name: string;
  academicYearName?: string;
  startDate?: string;
  endDate?: string;
  status: 'active' | 'upcoming' | 'completed';
  createdAt?: unknown;
}

export interface AcademicYear {
  id: string;
  label: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  createdAt?: unknown;
}

export interface Enrollment {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail?: string;
  identifier?: string;
  courseId: string;
  courseName?: string;
  semesterName?: string;
  status: 'enrolled' | 'completed' | 'withdrawn';
  createdAt?: unknown;
}

export interface FacultyAssignment {
  id: string;
  facultyId: string;
  facultyName?: string;
  subjectId: string;
  subjectName?: string;
  courseId: string;
  courseName?: string;
  createdAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName?: string;
  facultyId: string;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  date: string;
  status: 'present' | 'absent' | 'leave';
  method: 'manual' | 'qr';
  correctionNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyMaterial {
  id: string;
  materialId?: string;
  title: string;
  description?: string;
  fileType: 'pdf' | 'doc' | 'ppt' | 'txt' | 'spreadsheet' | 'image' | 'video' | 'audio' | 'archive' | 'link';
  fileUrl: string;
  fileName?: string;
  storageProvider?: 'supabase' | 'firebase' | 'external_link';
  storageBucket?: string;
  bucketName?: string;
  storagePath?: string;
  fileSizeBytes?: number;
  fileSize?: number;
  mimeType?: string;
  status?: 'published' | 'draft';
  published?: boolean;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  facultyId: string;
  staffId?: string;
  facultyName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Assignment {
  id: string;
  title: string;
  instructions?: string;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  facultyId: string;
  facultyName?: string;
  dueDate: string;
  maxMarks: number;
  allowLate?: boolean;
  status: 'published' | 'draft' | 'closed';
  createdAt?: unknown;
}

export interface Submission {
  id: string;
  assignmentId: string;
  assignmentTitle?: string;
  subjectId?: string;
  studentId: string;
  studentName?: string;
  facultyId: string;
  content?: string;
  fileUrl?: string;
  fileName?: string;
  storageProvider?: 'supabase' | 'firebase' | 'external_link';
  storageBucket?: string;
  storagePath?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  isLate?: boolean;
  status: 'submitted' | 'graded';
  marks?: number;
  maxMarks?: number;
  feedback?: string;
  aiDraftFeedback?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamQuestion {
  id: string;
  type: 'mcq' | 'true_false' | 'descriptive';
  question: string;
  options?: string[];
  correctAnswer?: string;
  marks: number;
}

export interface Examination {
  id: string;
  title: string;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  facultyId: string;
  durationMinutes: number;
  totalMarks: number;
  scheduledDate?: string;
  deadline?: string;
  randomizeQuestions?: boolean;
  status: 'draft' | 'published' | 'completed';
  questions?: ExamQuestion[];
  createdAt?: unknown;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examTitle?: string;
  subjectId?: string;
  studentId: string;
  studentName?: string;
  facultyId: string;
  answers?: Record<string, string>;
  autoScore?: number;
  manualScore?: number;
  totalScore?: number;
  totalMarks?: number;
  status: 'in_progress' | 'submitted' | 'evaluated';
  feedback?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionBankItem {
  id: string;
  subjectId: string;
  subjectName?: string;
  facultyId: string;
  type: 'mcq' | 'true_false' | 'descriptive';
  question: string;
  options?: string[];
  correctAnswer?: string;
  marks: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  createdAt?: unknown;
}

export interface ResultRecord {
  id: string;
  studentId: string;
  studentName?: string;
  facultyId: string;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  semesterName?: string;
  internalMarks?: number;
  examMarks?: number;
  totalMarks: number;
  maxMarks: number;
  grade: string;
  published: boolean;
  createdAt?: unknown;
}

export interface TimetableSlot {
  id: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  startTime: string;
  endTime: string;
  subjectId?: string;
  subjectName: string;
  courseId?: string;
  courseName?: string;
  facultyId?: string;
  facultyName?: string;
  room?: string;
  createdAt?: unknown;
}

export interface LiveClass {
  id: string;
  title: string;
  subjectId: string;
  subjectName?: string;
  courseId?: string;
  facultyId: string;
  facultyName?: string;
  meetUrl: string;
  scheduledAt: string;
  durationMinutes?: number;
  status: 'scheduled' | 'live' | 'completed';
  createdAt?: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'faculty' | 'student';
  authorId: string;
  authorName?: string;
  authorRole: 'admin' | 'faculty';
  priority?: 'normal' | 'important' | 'urgent';
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'assignment' | 'exam' | 'result' | 'attendance' | 'live_class' | 'announcement' | 'feedback';
  read: boolean;
  createdAt?: unknown;
}

export interface Message {
  id: string;
  senderId: string;
  senderName?: string;
  senderRole?: UserRole;
  recipientId: string;
  recipientName?: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
}

export interface Certificate {
  id: string;
  studentId: string;
  studentName: string;
  courseName?: string;
  title: string;
  issuedBy?: string;
  verificationCode: string;
  issueDate?: string;
  storageProvider?: 'supabase' | 'firebase' | 'external_link';
  storageBucket?: string;
  storagePath?: string;
  fileUrl?: string;
  fileName?: string;
  createdAt?: unknown;
}

export interface AISession {
  id: string;
  userId: string;
  mode: string;
  language: LanguageCode;
  prompt: string;
  response: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName?: string;
  actorRole?: UserRole;
  action: string;
  target?: string;
  details?: string;
  createdAt?: unknown;
}

export interface SystemSetting {
  id: string;
  institutionName: string;
  institutionCode?: string;
  lowAttendanceThreshold: number;
  defaultLanguage?: LanguageCode;
  allowLateSubmissionsDefault?: boolean;
  academicTerm?: string;
  updatedAt?: unknown;
}
