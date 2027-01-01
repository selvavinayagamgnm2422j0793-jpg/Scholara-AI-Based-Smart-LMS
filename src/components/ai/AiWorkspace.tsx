import { useState, useEffect, type FormEvent } from 'react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, where, deleteDoc, doc } from 'firebase/firestore';
import { Trash2, Send, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import { callAiEndpoint } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, Input, Label, Select, Textarea, SectionHeader, EmptyState } from '../ui/Primitives';
import { formatShortDate } from '../../lib/utils';
import type { AISession, LanguageCode, Subject } from '../../types/lms';

type AiTool = 'assistant' | 'notes' | 'quiz' | 'planner' | 'performance' | 'career';

interface GeneratedQuestion {
  type: 'mcq' | 'true_false';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation?: string;
  marks: number;
}

export function AiWorkspace({
  role,
  defaultTool = 'assistant',
  performanceSummary = '',
  subjects = [],
}: {
  role: 'faculty' | 'student';
  defaultTool?: AiTool;
  performanceSummary?: string;
  subjects?: Subject[];
}) {
  const { firebaseUser, profile } = useAuth();
  const [tool, setTool] = useState<AiTool>(defaultTool);
  const [language, setLanguage] = useState<LanguageCode>(profile?.preferredLanguage || 'en');
  const [loading, setLoading] = useState(false);
  const [resultText, setResultText] = useState('');
  const [generatedQuiz, setGeneratedQuiz] = useState<GeneratedQuestion[]>([]);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<AISession[]>([]);

  // Form states
  const [prompt, setPrompt] = useState('');
  const [topic, setTopic] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [quizCount, setQuizCount] = useState(5);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [hoursPerDay, setHoursPerDay] = useState(4);
  const [examWindow, setExamWindow] = useState('');
  const [focusAreas, setFocusAreas] = useState('');
  const [interests, setInterests] = useState('');
  const [skills, setSkills] = useState('');
  const [careerMode, setCareerMode] = useState<'career' | 'skill_assessment'>('career');
  const [perfInput, setPerfInput] = useState(performanceSummary);

  useEffect(() => {
    setTool(defaultTool);
  }, [defaultTool]);

  useEffect(() => {
    if (performanceSummary) setPerfInput(performanceSummary);
  }, [performanceSummary]);

  const loadHistory = async () => {
    if (!firebaseUser) return;
    try {
      const q = query(
        collection(db, 'aiSessions'),
        where('userId', '==', firebaseUser.uid),
        limit(12)
      );
      const snap = await getDocs(q);
      setHistory(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AISession, 'id'>) }))
          .reverse()
      );
    } catch {
      // silent
    }
  };

  useEffect(() => {
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const saveSession = async (modeLabel: string, promptStr: string, responseStr: string) => {
    if (!firebaseUser) return;
    try {
      await addDoc(collection(db, 'aiSessions'), {
        userId: firebaseUser.uid,
        mode: modeLabel,
        language,
        prompt: promptStr.slice(0, 2900),
        response: responseStr.slice(0, 11800),
        createdAt: serverTimestamp(),
      });
      await loadHistory();
    } catch {
      // non-blocking
    }
  };

  const selectedSubject = subjects.find((s) => s.id === subjectId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResultText('');
    setGeneratedQuiz([]);

    try {
      if (tool === 'assistant') {
        const res = await callAiEndpoint<{ text: string }>('/api/ai/assistant', {
          prompt,
          mode: role === 'faculty' ? 'teaching' : 'study',
          language,
          subjectContext: selectedSubject?.name,
        });
        setResultText(res.text);
        await saveSession(role === 'faculty' ? 'Teaching Assistant' : 'Study Assistant', prompt, res.text);
      } else if (tool === 'notes') {
        const res = await callAiEndpoint<{ text: string }>('/api/ai/notes', {
          topic,
          subject: selectedSubject?.name,
          language,
        });
        setResultText(res.text);
        await saveSession('Notes Generator', topic, res.text);
      } else if (tool === 'quiz') {
        const res = await callAiEndpoint<{ questions: GeneratedQuestion[] }>('/api/ai/quiz', {
          topic,
          subject: selectedSubject?.name,
          count: quizCount,
          difficulty,
          language,
        });
        setGeneratedQuiz(res.questions || []);
        await saveSession(
          'Quiz Generator',
          `${topic} (${quizCount} ${difficulty})`,
          `${(res.questions || []).length} questions generated for review.`
        );
      } else if (tool === 'planner') {
        const list = subjects.length
          ? subjects.map((s) => s.name)
          : topic
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
        if (!list.length) {
          toast.error('Add at least one subject to build a study plan.');
          setLoading(false);
          return;
        }
        const res = await callAiEndpoint<{ text: string }>('/api/ai/study-planner', {
          subjects: list,
          hoursPerDay,
          examWindow,
          focusAreas,
          language,
        });
        setResultText(res.text);
        await saveSession('Study Planner', list.join(', '), res.text);
      } else if (tool === 'performance') {
        const res = await callAiEndpoint<{ text: string }>('/api/ai/performance', {
          summary: perfInput || 'No academic metrics entered yet. Provide general study improvement strategies.',
          audience: role,
          language,
        });
        setResultText(res.text);
        await saveSession('Performance Analysis', perfInput.slice(0, 200) || 'Summary', res.text);
      } else if (tool === 'career') {
        const res = await callAiEndpoint<{ text: string }>('/api/ai/career', {
          interests,
          currentSkills: skills,
          program: profile?.departmentName || 'Undergraduate',
          mode: careerMode,
          language,
        });
        setResultText(res.text);
        await saveSession(careerMode === 'career' ? 'Career Guidance' : 'Skill Assessment', interests, res.text);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setLoading(false);
    }
  };

  const saveQuestionToBank = async (q: GeneratedQuestion) => {
    if (!firebaseUser || !subjectId) {
      toast.error('Please select a subject before saving to Question Bank.');
      return;
    }
    try {
      await addDoc(collection(db, 'questionBank'), {
        subjectId,
        subjectName: selectedSubject?.name || '',
        facultyId: firebaseUser.uid,
        type: q.type,
        question: q.question.slice(0, 990),
        options: q.options || [],
        correctAnswer: (q.correctAnswer || '').slice(0, 490),
        marks: q.marks || 1,
        difficulty,
        createdAt: serverTimestamp(),
      });
      toast.success('Question saved to Question Bank for review.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save question.');
    }
  };

  const copyResult = () => {
    navigator.clipboard.writeText(resultText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const deleteHistoryItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'aiSessions', id));
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch {
      toast.error('Unable to delete session.');
    }
  };

  const toolTabs: Array<{ id: AiTool; label: string }> =
    role === 'faculty'
      ? [
          { id: 'assistant', label: 'Teaching Assistant' },
          { id: 'notes', label: 'Notes Generator' },
          { id: 'quiz', label: 'Quiz Generator' },
          { id: 'performance', label: 'Performance Analysis' },
        ]
      : [
          { id: 'assistant', label: 'Study Assistant' },
          { id: 'notes', label: 'Notes Generator' },
          { id: 'quiz', label: 'Practice Quiz' },
          { id: 'planner', label: 'Study Planner' },
          { id: 'performance', label: 'Performance' },
          { id: 'career', label: 'Career & Skills' },
        ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title={role === 'faculty' ? 'AI Teaching Assistant' : 'AI Study & Career Workspace'}
        subtitle="Powered by Gemini via secure server-side API · Supports English and Tamil (தமிழ்)."
        action={
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                language === 'en'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                language === 'ta'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              தமிழ்
            </button>
          </div>
        }
      />

      {/* Tool selector tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#111827]">
        {toolTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTool(t.id);
              setResultText('');
              setGeneratedQuiz([]);
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tool === t.id
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Input Form */}
        <Card className="p-6 lg:col-span-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {subjects.length > 0 && ['assistant', 'notes', 'quiz'].includes(tool) && (
              <div>
                <Label htmlFor="ai-subject">Subject context</Label>
                <Select id="ai-subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                  <option value="">General academic context</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {tool === 'assistant' && (
              <div>
                <Label htmlFor="ai-prompt">
                  {role === 'faculty' ? 'Lesson plan, rubric, or teaching question' : 'Ask an academic question'}
                </Label>
                <Textarea
                  id="ai-prompt"
                  rows={5}
                  placeholder={
                    language === 'ta'
                      ? 'உங்கள் பாடக் கேள்வியை தமிழ் அல்லது ஆங்கிலத்தில் கேட்கவும்...'
                      : role === 'faculty'
                        ? 'Draft a 50-minute lesson outline on relational normalization with class discussion prompts...'
                        : 'Explain Dijkstra’s shortest path algorithm with a step-by-step example...'
                  }
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  required
                />
              </div>
            )}

            {(tool === 'notes' || tool === 'quiz') && (
              <div>
                <Label htmlFor="ai-topic">Topic</Label>
                <Input
                  id="ai-topic"
                  placeholder="e.g., Operating System Deadlocks"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  required
                />
              </div>
            )}

            {tool === 'quiz' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="ai-count">Questions</Label>
                  <Input
                    id="ai-count"
                    type="number"
                    min={1}
                    max={10}
                    value={quizCount}
                    onChange={(e) => setQuizCount(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label htmlFor="ai-diff">Difficulty</Label>
                  <Select
                    id="ai-diff"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </Select>
                </div>
              </div>
            )}

            {tool === 'planner' && (
              <>
                {subjects.length === 0 && (
                  <div>
                    <Label htmlFor="ai-plan-subs">Subjects (comma-separated)</Label>
                    <Input
                      id="ai-plan-subs"
                      placeholder="Data Structures, DBMS, Discrete Math"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      required
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="ai-hours">Hours / day</Label>
                    <Input
                      id="ai-hours"
                      type="number"
                      min={1}
                      max={16}
                      value={hoursPerDay}
                      onChange={(e) => setHoursPerDay(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <Label htmlFor="ai-window">Target exam window</Label>
                    <Input
                      id="ai-window"
                      placeholder="e.g., Next 3 weeks"
                      value={examWindow}
                      onChange={(e) => setExamWindow(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="ai-focus">Priority focus areas</Label>
                  <Textarea
                    id="ai-focus"
                    rows={3}
                    placeholder="Topics needing extra practice..."
                    value={focusAreas}
                    onChange={(e) => setFocusAreas(e.target.value)}
                  />
                </div>
              </>
            )}

            {tool === 'performance' && (
              <div>
                <Label htmlFor="ai-perf">Academic summary to analyze</Label>
                <Textarea
                  id="ai-perf"
                  rows={6}
                  placeholder="Enter attendance %, marks breakdown, or subject scores..."
                  value={perfInput}
                  onChange={(e) => setPerfInput(e.target.value)}
                  required
                />
              </div>
            )}

            {tool === 'career' && (
              <>
                <div>
                  <Label htmlFor="ai-cmode">Guidance mode</Label>
                  <Select
                    id="ai-cmode"
                    value={careerMode}
                    onChange={(e) => setCareerMode(e.target.value as 'career' | 'skill_assessment')}
                  >
                    <option value="career">Career Guidance &amp; Electives</option>
                    <option value="skill_assessment">Skill Readiness Assessment</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="ai-interests">Academic &amp; career interests</Label>
                  <Textarea
                    id="ai-interests"
                    rows={3}
                    placeholder="e.g., Backend engineering, applied ML, renewable energy..."
                    value={interests}
                    onChange={(e) => setInterests(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="ai-skills">Current skills &amp; projects</Label>
                  <Textarea
                    id="ai-skills"
                    rows={3}
                    placeholder="e.g., Python, SQL, React, final-year capstone..."
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                  />
                </div>
              </>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              <Send className="h-4 w-4" />
              {loading ? 'Generating response...' : 'Generate'}
            </Button>
          </form>
        </Card>

        {/* Output Panel */}
        <Card className="p-6 lg:col-span-7 flex flex-col">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Output {role === 'faculty' && tool === 'quiz' ? '· Review before publishing' : ''}
            </h3>
            {resultText && (
              <Button variant="outline" size="sm" onClick={copyResult}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
            )}
          </div>

          {loading ? (
            <div className="space-y-3 py-4">
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : generatedQuiz.length > 0 ? (
            <div className="space-y-4">
              {generatedQuiz.map((q, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {idx + 1}. {q.question}
                    </p>
                    <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                      {q.marks}m · {q.type === 'mcq' ? 'MCQ' : 'T/F'}
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {(q.options || []).map((opt, oi) => (
                      <li
                        key={oi}
                        className={opt === q.correctAnswer ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}
                      >
                        • {opt} {opt === q.correctAnswer ? '(Correct)' : ''}
                      </li>
                    ))}
                  </ul>
                  {q.explanation && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{q.explanation}</p>
                  )}
                  {role === 'faculty' && (
                    <div className="mt-3 flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => void saveQuestionToBank(q)}>
                        Save to Question Bank
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : resultText ? (
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {resultText}
            </div>
          ) : (
            <EmptyState
              title="Ready when you are"
              description="Fill in the details on the left to generate structured academic guidance, notes, quizzes, or plans in English or Tamil."
            />
          )}
        </Card>
      </div>

      {/* Saved AI Sessions */}
      {history.length > 0 && (
        <Card className="p-6">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Recent private AI history
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-4 py-3">
                <button
                  type="button"
                  onClick={() => setResultText(item.response)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.prompt}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.mode} · {item.language === 'ta' ? 'தமிழ்' : 'English'} · {formatShortDate(item.createdAt)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteHistoryItem(item.id)}
                  aria-label="Delete session"
                  className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
