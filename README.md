# Scholara — AI-Based Smart Learning Management System (LMS)

A modern, secure, role-based Learning Management System for colleges and educational institutions built with **React + TypeScript + Tailwind CSS**, **Express + Google Gemini API**, and **Firebase (Authentication, Firestore, Storage)**.

## Features Overview

- **Single Common Login**: Email/password, Sign in with Google, Forgot/Reset Password, automatic role-based redirect, session restoration on refresh, and zero public registration.
- **Admin Portal**: Student & Faculty email authorization, deactivation controls, Departments, Courses, Subjects, Semesters, Academic Years, Enrollments, Attendance reports, Examinations, Results & verifiable Certificates, Timetable, Announcements, Reports & Analytics (CSV, Excel `.xls`, Print/PDF), System Settings, and immutable Audit Logs.
- **Faculty Portal**: My Classes, My Subjects, Course Materials (Firebase Storage uploads or HTTPS links), Daily & QR-code Attendance, Assignment Management, Evaluation with AI Draft Feedback review, Timed Online Examination Builder (MCQ, True/False, Descriptive), Question Bank, Marks & Grade Publication, Student Performance Analytics, Timetable, Google Meet Live Classes, Announcements, Direct Messaging, and AI Teaching Assistant.
- **Student Portal**: Enrolled Courses & Subjects, Study Materials, Subject-wise Attendance with low-attendance alert threshold, Assignment Submission (text + file upload), Timed Online Examination Runner with automatic objective scoring, Published Marks & Grade Sheet, Learning Progress charts, Timetable, Google Meet Live Classes, Notifications, Direct Messaging, Verifiable Certificates with QR code, and Bilingual **English & Tamil (தமிழ்)** AI Study & Career Guidance Workspace.

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, Sonner, `qrcode.react`
- **Backend**: Express (`server.ts`) with `@google/genai` (Interactions API, `gemini-helium`), Zod validation, Firebase ID token verification, per-user rate limiting
- **Database & Auth**: Firebase Firestore (26 structured collections), Firebase Authentication, Firebase Storage
- **Deployment**: Vercel (`vercel.json` included) / Node.js server

## First Admin Account Setup (Secure Bootstrap)

1. The application ships with a verified Admin bootstrap configured in both `firestore.rules` and `src/lib/firebase.ts`.
2. Sign in on the login page using the verified Google account configured as the initial Admin email.
3. Upon first login, your `users/{uid}` profile is created with `role: "admin"` and `status: "active"`.
4. All Faculty and Student accounts must be **pre-authorized** by the Admin under **Admin Portal → Student Management / Faculty Management → Authorize**. Public registration is strictly disabled.
5. Before deploying broadly, update the bootstrapped admin email in `firestore.rules` and `src/lib/firebase.ts` if transferring ownership, and redeploy `firestore.rules`.

## External Service Configuration

### Environment Variables (`.env`)

Copy `.env.example` and configure:

- `GEMINI_API_KEY` — Google Gemini API key (server-side only; never exposed to the browser)
- `APP_URL` — Public hosted URL of the application
- `FIREBASE_WEB_API_KEY` *(optional override)* — Automatically read from `firebase-applet-config.json`

### Firebase Console Checklist

1. **Google Sign-In**: Enabled automatically when provisioned via AI Studio.
2. **Email / Password Sign-In** *(optional)*: Enable in Firebase Console → Authentication → Sign-in method → Email/Password so authorized users can also sign in with passwords and use Forgot Password reset emails.
3. **Firestore Security Rules**: Deploy `firestore.rules` and `firestore.indexes.json` via Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
4. **Firebase Storage Rules**: Deploy `storage.rules`:
   ```bash
   firebase deploy --only storage
   ```
5. **Firebase Cloud Messaging (Optional Push)**: Configure a Web Push VAPID key in Firebase Console → Project Settings → Cloud Messaging when adding background browser push workers.

## Local Development

```bash
npm install
npm run dev
```

The Express backend mounts Vite in development mode on `http://localhost:3000`.

## Production Build & Type Check

```bash
npm run lint
npm run build
npm run start
```

## Security Verification Summary

- `GEMINI_API_KEY` is accessed exclusively on the server (`server.ts`).
- Every `/api/ai/*` endpoint verifies the caller's Firebase ID token and enforces per-user rate limiting and Zod input validation.
- Firestore Security Rules (`firestore.rules`) enforce default-deny access, strict payload key/size checks, immutable `createdAt`/`uid` fields, PII isolation on `users`, private scoping on `attendance`, `submissions`, `examAttempts`, `results`, `certificates`, `notifications`, and `aiSessions`, and admin-only allowlist management on `authorizedUsers`.
- Always review and test `firestore.rules` against your institution's compliance policies before rolling out to a large campus.

## Vercel Deployment

1. Push this repository to GitHub.
2. Import into Vercel and add `GEMINI_API_KEY` under Project Settings → Environment Variables.
3. `vercel.json` handles SPA routing rewrites and security headers.
