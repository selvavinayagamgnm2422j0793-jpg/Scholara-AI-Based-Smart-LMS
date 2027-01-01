import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  handleBucketHealth,
  handleDeleteObject,
  handleSignedDownload,
  handleSignedUpload,
  handleStorageStatus,
  handleVerifyObject,
} from './api/_lib/storageHandlers.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Load Firebase public config for server-side ID token verification
let firebaseApiKey = process.env.FIREBASE_WEB_API_KEY || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (raw?.apiKey) firebaseApiKey = String(raw.apiKey);
  }
} catch {
  // Ignore read errors; auth middleware will report if unavailable
}

// Initialize Gemini SDK (strictly server-side)
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

// Lightweight per-user in-memory rate limiter (20 AI requests / minute)
const rateBucket = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;

function checkRateLimit(userKey: string): boolean {
  const now = Date.now();
  const hits = (rateBucket.get(userKey) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_MAX) {
    rateBucket.set(userKey, hits);
    return false;
  }
  hits.push(now);
  rateBucket.set(userKey, hits);
  return true;
}

interface AuthedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

// Verify Firebase ID token via Identity Toolkit REST endpoint (no IAM required)
async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken || idToken.length > 4096) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    if (!firebaseApiKey) {
      res.status(500).json({ error: 'Firebase verification is not configured on the server.' });
      return;
    }

    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      users?: Array<{ localId: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = payload.users?.[0];
    if (!user || user.disabled) {
      res.status(403).json({ error: 'User account is disabled or not found.' });
      return;
    }

    if (!checkRateLimit(user.localId)) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment before sending more AI requests.' });
      return;
    }

    req.user = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Unable to verify authentication token.' });
  }
}

function handleAiError(err: unknown, res: Response) {
  const message = err instanceof Error ? err.message : 'Unexpected AI service error.';
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('GEMINI_API_KEY')) {
    res.status(503).json({
      error: 'AI service configuration needs attention. Please check your Gemini API key in Settings > Secrets.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    res.status(429).json({
      error: 'AI quota reached for now. Please try again shortly or upgrade your key quota in Settings > Secrets.',
    });
    return;
  }
  res.status(500).json({ error: message });
}

const langInstruction = (lang: 'en' | 'ta') =>
  lang === 'ta'
    ? 'Respond clearly in natural, academic Tamil (தமிழ்). Keep standard technical terms in English in parentheses where helpful for college students.'
    : 'Respond clearly in well-structured, concise academic English.';

const assistantSchema = z.object({
  prompt: z.string().min(1).max(3000),
  mode: z.enum(['study', 'teaching', 'general']).default('study'),
  language: z.enum(['en', 'ta']).default('en'),
  subjectContext: z.string().max(400).optional(),
});

const notesSchema = z.object({
  topic: z.string().min(2).max(300),
  subject: z.string().max(160).optional(),
  level: z.enum(['undergraduate', 'postgraduate', 'introductory']).default('undergraduate'),
  language: z.enum(['en', 'ta']).default('en'),
});

const quizSchema = z.object({
  topic: z.string().min(2).max(300),
  subject: z.string().max(160).optional(),
  count: z.number().int().min(1).max(10).default(5),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  language: z.enum(['en', 'ta']).default('en'),
});

const feedbackSchema = z.object({
  assignmentTitle: z.string().min(2).max(200),
  instructions: z.string().max(1500).optional(),
  submissionText: z.string().min(5).max(4000),
  maxMarks: z.number().min(1).max(1000).default(100),
  language: z.enum(['en', 'ta']).default('en'),
});

const plannerSchema = z.object({
  subjects: z.array(z.string().max(120)).min(1).max(12),
  hoursPerDay: z.number().min(1).max(16).default(4),
  examWindow: z.string().max(120).optional(),
  focusAreas: z.string().max(500).optional(),
  language: z.enum(['en', 'ta']).default('en'),
});

const performanceSchema = z.object({
  summary: z.string().min(5).max(3000),
  audience: z.enum(['student', 'faculty']).default('student'),
  language: z.enum(['en', 'ta']).default('en'),
});

const careerSchema = z.object({
  interests: z.string().min(3).max(800),
  currentSkills: z.string().max(800).optional(),
  program: z.string().max(160).optional(),
  mode: z.enum(['career', 'skill_assessment']).default('career'),
  language: z.enum(['en', 'ta']).default('en'),
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.get('/api/storage/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = handleStorageStatus();
  res.status(result.status).json(result.body);
});

app.post('/api/storage/signed-upload', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleSignedUpload(req.headers.authorization, req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/storage/signed-download', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleSignedDownload(req.headers.authorization, req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/storage/verify-object', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleVerifyObject(req.headers.authorization, req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/storage/health', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleBucketHealth(req.headers.authorization);
  res.status(result.status).json(result.body);
});

app.post('/api/storage/delete', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleDeleteObject(req.headers.authorization, req.body);
  res.status(result.status).json(result.body);
});

app.post('/api/ai/assistant', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = assistantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.', details: parsed.error.flatten() });
    return;
  }
  const { prompt, mode, language, subjectContext } = parsed.data;
  try {
    const ai = getGeminiClient();
    const rolePrompt =
      mode === 'teaching'
        ? 'You are an expert university pedagogy and AI Teaching Assistant helping college faculty design lesson plans, lecture explanations, rubrics, and engaging examples.'
        : 'You are a supportive, accurate university AI Study Assistant helping college students master concepts step by step with clear examples and key takeaways.';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: subjectContext ? `Context: ${subjectContext}\n\nQuestion: ${prompt}` : prompt,
      system_instruction: `${rolePrompt} ${langInstruction(language)} Use clean Markdown headings, bullet points, and short paragraphs.`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/notes', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = notesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { topic, subject, level, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Create comprehensive ${level}-level lecture & study notes for "${topic}"${subject ? ` in the subject "${subject}"` : ''}. Include: 1) Core Overview, 2) Key Concepts & Definitions, 3) Worked Examples or Applications, 4) Summary & Revision Points, 5) Self-Check Questions.`,
      system_instruction: `You are a university curriculum author. ${langInstruction(language)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/quiz', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = quizSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { topic, subject, count, difficulty, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Generate ${count} ${difficulty}-difficulty assessment questions on "${topic}"${subject ? ` (${subject})` : ''}. Mix multiple choice (4 options) and true/false questions. ${langInstruction(language)}`,
      system_instruction: 'Return strictly valid JSON matching the requested schema. Every MCQ must have exactly 4 distinct options and correctAnswer matching one option verbatim.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['mcq', 'true_false'] },
              question: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctAnswer: { type: 'string' },
              explanation: { type: 'string' },
              marks: { type: 'number' },
            },
            required: ['type', 'question', 'options', 'correctAnswer', 'marks'],
          },
        },
      },
    });
    const raw = interaction.output_text?.trim() || '[]';
    const questions = JSON.parse(raw);
    res.json({ questions });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/feedback', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { assignmentTitle, instructions, submissionText, maxMarks, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Assignment: ${assignmentTitle}\nInstructions: ${instructions || 'Evaluate clarity, accuracy, completeness, and depth.'}\nMax Marks: ${maxMarks}\n\nStudent Submission:\n${submissionText}\n\nProvide a constructive DRAFT evaluation for the faculty member to review before publishing. Include: Strengths, Areas to Improve, Suggested Marks (out of ${maxMarks}), and Specific Next Steps.`,
      system_instruction: `You are assisting a college professor with objective rubric-aligned draft feedback. Clearly treat your output as a faculty review draft. ${langInstruction(language)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/study-planner', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = plannerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { subjects, hoursPerDay, examWindow, focusAreas, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Build a realistic 7-day college study timetable.\nSubjects: ${subjects.join(', ')}\nAvailable Hours/Day: ${hoursPerDay}\nExam/Goal Window: ${examWindow || 'Upcoming semester exams'}\nPriority Areas: ${focusAreas || 'Balanced coverage'}\nInclude daily focus blocks, active recall breaks, and a weekend revision review.`,
      system_instruction: `You are an academic success coach. ${langInstruction(language)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/performance', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = performanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { summary, audience, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const role =
      audience === 'faculty'
        ? 'Provide cohort performance insights, intervention suggestions for at-risk students, and instructional recommendations.'
        : 'Provide encouraging academic performance analysis, concrete improvement steps, and 3 personalized course/topic recommendations based on strengths and gaps.';
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Academic Data Summary:\n${summary}`,
      system_instruction: `You are an institutional academic analyst. ${role} ${langInstruction(language)} Do not invent grades or numbers not present in the summary.`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

app.post('/api/ai/career', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = careerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.' });
    return;
  }
  const { interests, currentSkills, program, mode, language } = parsed.data;
  try {
    const ai = getGeminiClient();
    const prompt =
      mode === 'skill_assessment'
        ? `Conduct an AI Skill Assessment for a student in "${program || 'Undergraduate Program'}". Interests: ${interests}. Current Skills: ${currentSkills || 'Not listed'}. Break down: 1) Current Readiness Strengths, 2) Critical Skill Gaps, 3) 90-Day Practice Roadmap, 4) Mini Self-Assessment Rubric.`
        : `Provide personalized Career Guidance for a student in "${program || 'Undergraduate Program'}". Interests: ${interests}. Current Skills: ${currentSkills || 'Not listed'}. Recommend: 1) Top 3 Career Tracks, 2) Required Technical & Soft Skills, 3) Suggested Electives & Certifications, 4) Portfolio Project Ideas.`;
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: `You are a university career advisor and industry mentor. ${langInstruction(language)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    handleAiError(err, res);
  }
});

// Mount Vite in dev or static build in production
async function start() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scholara LMS server listening on http://localhost:${PORT}`);
  });
}

start();
