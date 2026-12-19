import { BIBLE_BOOKS } from "@/lib/bible-books";
import { QuizReferenceContext, useQuizNavigation, type QuizResumeRequest } from "./quiz-navigation";
import { QuizHelp } from "./quiz-help";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ChartNoAxesColumnIcon, ChevronDownIcon, DownloadIcon, GraduationCapIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loadQuizBank } from "@/lib/quiz/data";
import { createId } from "@/lib/reader-layout";
import { createQuizSession, filterQuizQuestions, QUIZ_KINDS, QUIZ_SKILLS, quizAnswerLabel, quizObjectives, quizScopeLabel, quizStats, selectQuizQuestions } from "@/lib/quiz/engine";
import { addQuizSession, claimQuizSession, exportQuizData, importQuizBackup, parseQuizBackup, readQuizSnapshot, releaseQuizSession, renewQuizSession, resetQuizData, subscribeQuiz, updateQuizSession } from "@/lib/quiz/storage";
import { useQuizOptions } from "@/hooks/use-quiz-options";
import { useQuizRewards } from "@/hooks/use-quiz-rewards";
import { QUIZ_MILESTONE_TARGETS, quizCompletionReward, type QuizCompletionReward } from "@/lib/quiz/rewards";
import { nextReadingQuizStep } from "@/lib/quiz/reading";
import { beginReadingQuiz, dismissReadingQuiz, offerReadingQuiz, skipReadingQuiz } from "@/lib/quiz/storage";
import { QuizReadingFlowCard } from "./quiz-reading-flow";
import { useReadChapters } from "@/hooks/use-read-chapters";
import type { QuizAction, QuizAnswer, QuizBackup, QuizBank, QuizFilters, QuizQuestion, QuizReadingFlow, QuizReadingRequest, QuizSession, QuizSnapshot } from "@/lib/quiz/types";
import { QuizEvidence } from "./quiz-controls";
import { QuizSetup } from "./quiz-setup";
import { QuizQuestionActions, QuizQuestionView, QuizResults } from "./quiz-session";
import { QuizReview } from "./quiz-review";

// Keep a failed-to-save draft available if Home unmounts this view. Never mix it into earned credit.
const LazyQuizMastery = lazy(async () => ({ default: (await import("./quiz-mastery")).QuizMastery }));
const LazyQuizCompletionBadges = lazy(async () => ({ default: (await import("./quiz-mastery")).QuizCompletionBadges }));
const LazyQuizRewards = lazy(async () => ({ default: (await import("./quiz-rewards")).QuizRewards }));
const LazyQuizCelebration = lazy(async () => ({ default: (await import("./quiz-rewards")).QuizCelebration }));
const drafts = new Map<string, QuizAnswer>();
const QUESTION_PAGE_SIZE = 25;
function download(value: unknown, name: string) { const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export type QuizPageProps = {
  initialBook?: string;
  initialChapter?: number;
  readingRequest?: QuizReadingRequest;
  readingChapters?: ReadonlySet<string>;
  onFinishReading?: () => void;
  sidebar?: boolean;
  resumeRequest?: QuizResumeRequest;
};
export function QuizPage(props: QuizPageProps) {
  const navigation = useQuizNavigation();
  const returning = props.sidebar && navigation?.passage?.sidebar ? navigation.passage.resume : null;
  const [bank, setBank] = useState<QuizBank | null>(null), [error, setError] = useState<string | null>(null), [retry, setRetry] = useState(0);
  useEffect(() => { let active = true; loadQuizBank().then(value => { if (active) { setBank(value); setError(null); } }).catch(e => { if (active) setError(String(e.message)); }); return () => { active = false; }; }, [retry]);
  if (!bank) return <div className="flex h-full flex-col gap-3 overflow-auto p-3">{error ? <><p role="alert">{error}</p><Button variant="outline" onClick={() => setRetry(n => n + 1)}>Retry loading quiz</Button></> : <><p role="status">Loading quiz…</p><Skeleton className="h-28 w-full" /></>}</div>;
  // Desktop sidebars stay mounted while collapsed. Release the editing lease
  // during a passage visit just as the mobile sheet does on unmount.
  if (returning && !navigation?.sidebarVisible) return null;
  return <QuizWorkspace bank={bank} {...props} resumeRequest={returning ?? props.resumeRequest} />;
}
function QuizWorkspace({ bank, initialBook = "Genesis", initialChapter = 1, readingRequest, readingChapters, onFinishReading, sidebar, resumeRequest }: QuizPageProps & { bank: QuizBank }) {
  const navigation = useQuizNavigation();
  const restored = useRef(false);
  const [origin] = useState(resumeRequest);
  const restoreScroll = useRef(origin?.scrollTop);
  const [owner] = useState(createId), [snapshot, setSnapshot] = useState<QuizSnapshot | null>(null), [error, setError] = useState<string | null>(null), [pending, setPending] = useState(0);
  const [view, setView] = useState<"setup" | "quiz" | "progress" | "questions">("setup"), [sessionId, setSessionId] = useState<string | null>(null), [draftVersion, setDraftVersion] = useState(0);
  const [options, setOptions] = useQuizOptions();
  const [rewardPreferences] = useQuizRewards();
  const [celebration, setCelebration] = useState<{ reward: QuizCompletionReward; expiresAt: number } | null>(null);
  const [scopeFilters, setFilters] = useState<QuizFilters>(() => ({ scope: "chapter", book: initialBook, chapter: initialChapter, skill: "all", difficulty: "all", readOnly: false }));
  const filters = useMemo(() => ({ ...scopeFilters, skill: options.skill, difficulty: options.difficulty, readOnly: options.readOnly }), [scopeFilters, options]);
  const length = String(options.length), mode = options.mode;
  const setLength = (length: string) => setOptions(current => ({ ...current, length: Number(length) as typeof options.length }));
  const setMode = (mode: QuizSession["mode"]) => setOptions(current => ({ ...current, mode }));
  const [search, setSearch] = useState("");
  const [readingFlowId, setReadingFlowId] = useState<string | null>(null), [readingRetry, setReadingRetry] = useState(0);
  const offeredRequest = useRef<string | null>(null);
  const [questionPage, setQuestionPage] = useState(0);
  const [reviewNow, setReviewNow] = useState(Date.now);
  const [confirmAction, setConfirmAction] = useState<{ title: string; description: string; run: () => void } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null), scroller = useRef<HTMLDivElement>(null), queue = useRef(Promise.resolve());
  const { readChapters: storedReadChapters } = useReadChapters();
  const readChapters = readingChapters ?? storedReadChapters;
  const [readingCardLimit, setReadingCardLimit] = useState(1);
  const refresh = useCallback(() => readQuizSnapshot(bank).then(value => { setSnapshot(value); setReviewNow(Date.now()); }).catch(e => setError(e.message)), [bank]);
  useEffect(() => { void refresh(); return subscribeQuiz(() => { void refresh(); }); }, [refresh]);
  useEffect(() => {
    if (view !== "progress") return;
    const tick = () => { if (document.visibilityState === "visible") setReviewNow(Date.now()); };
    const interval = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", tick); document.removeEventListener("visibilitychange", tick); };
  }, [view]);
  useEffect(() => {
    if (!sessionId) return;
    const id = sessionId;
    const interval = window.setInterval(() => { void renewQuizSession(bank, id, owner).catch(e => setError(e.message)); }, 20_000);
    return () => { window.clearInterval(interval); void releaseQuizSession(bank, id, owner).catch(() => { /* Lease expiration also releases a crashed/closed view. */ }); };
  }, [bank, owner, sessionId]);
  const run = useCallback((task: () => Promise<QuizSnapshot>, after?: (value: QuizSnapshot) => void) => {
    setPending(n => n + 1);
    queue.current = queue.current.then(async () => { try { const next = await task(); setSnapshot(next); setError(null); after?.(next); } catch (e) { setError(e instanceof Error ? e.message : "Quiz operation failed."); } finally { setPending(n => n - 1); } });
  }, []);
  useEffect(() => {
    if (!readingRequest) return;
    const requestKey = `${readingRequest.id}:${readingRetry}`;
    if (offeredRequest.current === requestKey) return;
    offeredRequest.current = requestKey;
    let result: Awaited<ReturnType<typeof offerReadingQuiz>>;
    run(async () => { result = await offerReadingQuiz(bank, readingRequest, options, owner, readChapters); return result.snapshot; }, () => {
      setReadingFlowId(result.flowId);
      if (result.sessionId) { setSessionId(result.sessionId); setView("quiz"); }
      else setView("setup");
    });
  }, [bank, readingRequest, readingRetry, options, owner, readChapters, run]);
  const stats = useMemo(() => quizStats(bank, snapshot?.attempts ?? [], reviewNow), [bank, snapshot, reviewNow]);
  const questions = useMemo(() => new Map(bank.questions.map(q => [q.id, q])), [bank]);
  const objectives = useMemo(() => quizObjectives(bank.questions), [bank]);
  const matchingQuestions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return bank.questions;
    return bank.questions.filter(q => `${q.prompt} ${q.book} ${q.id}`.toLowerCase().includes(query));
  }, [bank, search]);
  const lastQuestionPage = Math.max(0, Math.ceil(matchingQuestions.length / QUESTION_PAGE_SIZE) - 1);
  const currentQuestionPage = Math.min(questionPage, lastQuestionPage);
  const questionStart = currentQuestionPage * QUESTION_PAGE_SIZE;
  const visibleQuestions = matchingQuestions.slice(questionStart, questionStart + QUESTION_PAGE_SIZE);
  const pool = useMemo(() => filterQuizQuestions(bank, filters, readChapters), [bank, filters, readChapters]);
  const sessionQuestionCount = useMemo(() => Math.min(Number(length), quizObjectives(pool).length), [length, pool]);
  const session = snapshot?.sessions.find(s => s.id === sessionId), entry = session?.entries[session.index], question = entry ? questions.get(entry.id) : undefined;
  useLayoutEffect(() => {
    // Each screen starts at its own heading, even after a long exercise or review.
    if (!scroller.current) return;
    if (view === "quiz" && sessionId && restoreScroll.current !== undefined) {
      scroller.current.scrollTop = restoreScroll.current;
      restoreScroll.current = undefined;
    } else scroller.current.scrollTop = 0;
  }, [view, sessionId, session?.index, session?.done, entry?.submitted, currentQuestionPage]);
  const draftKey = session && entry ? `${session.id}:${entry.id}` : "";
  // draftVersion deliberately subscribes this view to local input changes between durable writes.
  void draftVersion;
  const locked = !!session && !session.done && session.owner !== owner;
  const answer = entry ? !locked && drafts.has(draftKey) ? drafts.get(draftKey)! : entry.answer : "";
  const mutate = (action: QuizAction, after?: (value: QuizSnapshot) => void) => { if (!session) return; run(() => updateQuizSession(bank, session.id, owner, action), value => after?.(value)); };
  const finishQuiz = () => mutate({ type: "finish" }, value => {
    if (!rewardPreferences.celebrations || !session) return;
    const completed = value.sessions.find(s => s.id === session.id)!;
    const reward = quizCompletionReward(bank, completed, value.attempts);
    if (reward) setCelebration({ reward, expiresAt: Date.now() + 4200 });
  });
  const changeAnswer = (value: QuizAnswer) => { if (!session || !entry) return; const key = draftKey; drafts.set(key, value); setDraftVersion(n => n + 1); mutate({ type: "answer", qid: entry.id, answer: value }, () => { if (JSON.stringify(drafts.get(key)) === JSON.stringify(value)) { drafts.delete(key); setDraftVersion(n => n + 1); } }); };
  const start = (selected: QuizQuestion[] = pool, label = filters.scope === "chapter" ? `${filters.book} ${filters.chapter}` : filters.scope === "book" ? `${filters.book} · ${filters.content === "connections" ? "connections sample" : "sample"}` : `${filters.scope === "OT" ? "Old Testament" : filters.scope === "NT" ? "New Testament" : "Whole Bible"} · ${filters.content === "connections" ? "connections sample" : "sample"}`, selectedMode = mode) => {
    const picked = selectQuizQuestions(bank, selected, snapshot?.attempts ?? [], Number(length));
    if (!picked.length) return;
    const created = createQuizSession(bank, picked, label, selectedMode, owner);
    run(() => addQuizSession(bank, created), () => { setSessionId(created.id); setView("quiz"); });
  };
  const resume = useCallback(function resume(s: QuizSession, takeover = false) {
    if (s.owner && s.owner !== owner && s.leaseUntil > Date.now() && !takeover) { setConfirmAction({ title: "Continue this quiz here?", description: "This session is open in another panel or browser tab. Taking over will make that view read-only.", run: () => resume(s, true) }); return; }
    run(() => claimQuizSession(bank, s.id, owner, takeover), next => { setReadingFlowId(next.readingFlows?.find(f => !f.closed && f.steps.some(step => step.sessionId === s.id && !step.skipped))?.id ?? null); setSessionId(s.id); setView("quiz"); });
  }, [bank, owner, run]);

  useEffect(() => {
    if (!snapshot || !resumeRequest || restored.current) return;
    restored.current = true;
    if (sidebar) navigation?.dismiss();
    const saved = snapshot.sessions.find(item => item.id === resumeRequest.sessionId);
    if (saved) resume(saved);
    else setError("This quiz is no longer available on this device.");
  }, [snapshot, resumeRequest, sidebar, navigation, resume]);

  const leaveForPassage = (questionId: string) => {
    if (!navigation || !session || (!sidebar && !onFinishReading)) return;
    const index = session.entries.findIndex(item => item.id === questionId);
    const flow = snapshot?.readingFlows?.find(item => item.id === readingFlowId);
    navigation.leaveForPassage({
      sidebar: !!sidebar,
      number: index + 1,
      total: session.entries.length,
      resume: {
        sessionId: session.id,
        bookIndex: flow?.bookIndex ?? Math.max(0, BIBLE_BOOKS.findIndex(book => book.name === initialBook)),
        chapterIndex: flow?.chapterIndex ?? initialChapter - 1,
        reviewId: session.done ? questionId : undefined,
        scrollTop: scroller.current?.scrollTop,
      },
    });
  };
  const exportData = async () => {
    try {
      await queue.current;
      const data = await exportQuizData();
      const unsavedDrafts = [...drafts].map(([key, value]) => ({ key, answer: value }));
      download({ type: "kjv-only-quiz", schema: 1, bank: bank.version, exported: new Date().toISOString(), ...data, unsavedDrafts }, "kjv-quiz-progress.json");
    } catch (e) { setError(e instanceof Error ? e.message : "Export failed."); }
  };
  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 20_000_000) throw new Error("Quiz backup is too large (maximum 20 MB).");
      const backup: QuizBackup = parseQuizBackup(JSON.parse(await file.text()), bank);
      setConfirmAction({ title: "Merge quiz progress?", description: `${backup.sessions.length} sessions and ${backup.attempts.length} attempts. Existing sessions are preserved; duplicate credit will not be added.`, run: () => run(() => importQuizBackup(bank, backup)) });
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid backup."); }
  };
  const total = { learned: [...stats.values()].filter(s => s.learned).length, mastered: [...stats.values()].filter(s => s.mastered).length, points: (snapshot?.attempts ?? []).reduce((n, a) => n + a.points, 0) };
  const pendingSessions = snapshot?.sessions.filter(s => !s.done) ?? [];
  const filterUpdate = (patch: Partial<QuizFilters>) => {
    setFilters(current => ({ ...current, ...patch }));
    setOptions(current => ({ ...current, ...(patch.skill !== undefined ? { skill: patch.skill } : {}), ...(patch.difficulty !== undefined ? { difficulty: patch.difficulty } : {}), ...(patch.readOnly !== undefined ? { readOnly: patch.readOnly } : {}) }));
  };
  const milestone = QUIZ_MILESTONE_TARGETS.filter(n => n >= 5 && n <= total.learned).at(-1);
  const saveAndLeave = () => { setView("setup"); setSessionId(null); setReadingFlowId(null); };
  const finishReadingForNow = () => { saveAndLeave(); onFinishReading?.(); };
  const continueReadingFlow = (flow: QuizReadingFlow, index: number) => {
    let nextSession: string | null = null;
    run(async () => { const result = await beginReadingQuiz(bank, flow.id, index, owner, readChapters); nextSession = result.sessionId; return result.snapshot; }, next => {
      setReadingFlowId(flow.id);
      if (nextSession) resume(next.sessions.find(s => s.id === nextSession)!);
      else { setSessionId(null); setView("setup"); }
    });
  };
  const readingCards = (snapshot?.readingFlows ?? []).filter(flow => view === "setup" ? !flow.closed && (flow.id === readingFlowId || nextReadingQuizStep(flow, snapshot!.sessions) >= 0) : view === "quiz" && flow.id === readingFlowId && flow.steps.some(step => step.sessionId === sessionId)).sort((a, b) => Number(b.id === readingFlowId) - Number(a.id === readingFlowId) || b.created - a.created);
  const confirmReset = () => setConfirmAction({ title: "Reset quiz progress?", description: "This removes all quiz sessions, points, and mastery on this browser. Reading progress is unaffected. Export a backup first if you want to keep your results.", run: () => { void resetQuizData().then(() => { drafts.clear(); setSessionId(null); setError(null); void refresh(); }).catch(e => setError(e.message)); } });
  const questionProps = session && question ? { session, question, answer, disabled: locked || pending > 0, mutate } : null;
  const inQuestion = view === "quiz" && questionProps && !questionProps.session.done;
  const readingOffer = !!onFinishReading && view === "setup" && readingCards.some(flow => flow.id === readingFlowId);
  // A reading quiz already has its own Resume button in the sequence.
  const readingSessions = new Set(readingCards.flatMap(flow => flow.steps.filter(step => !step.skipped).map(step => step.sessionId)));
  const resumable = pendingSessions.filter(s => !readingSessions.has(s.id)).sort((a, b) => b.updated - a.updated);
  const resumeRow = (s: QuizSession) => <div key={s.id} className="flex items-center justify-between gap-2">
    <div className="min-w-0 wrap-anywhere">
      <p className="text-sm font-medium">{s.label}</p>
      <p className="text-xs text-muted-foreground">{s.entries.filter(e => e.submitted).length}/{s.entries.length} submitted · {s.mode}</p>
    </div>
    <Button size="lg" variant="outline" disabled={pending > 0} onClick={() => resume(s)}>Continue</Button>
  </div>;

  const content = (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-2 py-2">
      {readingOffer ? null : inQuestion ? (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Button variant="ghost" onClick={readingCards.length ? finishReadingForNow : saveAndLeave} disabled={pending > 0}>
            <ArrowLeftIcon data-icon="inline-start" />{readingCards.length ? "Finish for now" : "Save & leave"}
          </Button>
          <p role="status" className="text-xs text-muted-foreground">{pending > 0 ? "Saving…" : error ? "Unsaved changes" : "Saved"}</p>
          <Button variant="ghost" onClick={() => { setReviewNow(Date.now()); setView("progress"); setSessionId(null); }} disabled={pending > 0}>
            <ChartNoAxesColumnIcon data-icon="inline-start" />Progress
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><GraduationCapIcon className="hidden size-5 @min-[21rem]:block" />Quiz</h2>
          {view === "setup" ? <p className="hidden text-xs text-muted-foreground @lg:block">{objectives.length} objectives</p> : null}
          <ToggleGroup value={view === "quiz" ? [] : [view]} onValueChange={values => {
            const next = values[0];
            if (next === "setup" || next === "progress" || next === "questions") {
              setReviewNow(Date.now());
              setSessionId(null);
              setReadingFlowId(null);
              setView(next);
            }
          }} variant="outline" aria-label="Quiz sections" className="ml-auto max-w-full flex-wrap">
            <ToggleGroupItem value="setup">Start</ToggleGroupItem>
            <ToggleGroupItem value="progress">Progress</ToggleGroupItem>
            <ToggleGroupItem value="questions" disabled={pendingSessions.length > 0}>Questions</ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
      {error ? <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive p-3 text-sm"><p>{error}</p><p>Keep Quiz open if an answer has not saved. Your draft remains available for retry or export.</p><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { if (entry && drafts.has(draftKey)) changeAnswer(drafts.get(draftKey)!); else { setError(null); if (readingRequest && !readingFlowId) setReadingRetry(n => n + 1); void refresh(); } }}>Retry</Button><Button size="sm" variant="outline" onClick={() => void exportData()}>Export backup</Button>{!snapshot ? <Button size="sm" variant="ghost" disabled={pending > 0} onClick={confirmReset}>Reset quiz progress</Button> : null}</div></div> : null}
      {!snapshot ? <p role="status">Opening saved quiz progress…</p> : null}
      {snapshot ? readingCards.slice(0, readingOffer ? 1 : readingCardLimit).map(flow => <QuizReadingFlowCard key={flow.id} flow={flow} sessions={snapshot.sessions} activeSessionId={view === "quiz" ? sessionId : null} pending={pending > 0 || locked}
        onStart={index => continueReadingFlow(flow, index)}
        onSkip={index => run(() => skipReadingQuiz(bank, flow.id, index, owner), () => { setReadingFlowId(flow.id); setSessionId(null); setView("setup"); })}
        onLater={finishReadingForNow}
        onDismiss={() => run(() => dismissReadingQuiz(bank, flow.id), () => { saveAndLeave(); onFinishReading?.(); })} />) : null}
      {!readingOffer && readingCards.length > readingCardLimit ? <Button size="sm" variant="outline" onClick={() => setReadingCardLimit(n => n + 5)}>Show more reading sequences ({readingCards.length - readingCardLimit})</Button> : null}
      {snapshot && view === "setup" && !readingOffer ? <>
        {resumable.length ? <section aria-label="Continue a quiz" className="flex flex-col gap-2 rounded-xl border p-3">
          {resumable.slice(0, 2).map(resumeRow)}
          {resumable.length > 2 ? <details>
            <summary className="cursor-pointer text-sm font-medium">More saved quizzes ({resumable.length - 2})</summary>
            <div className="mt-2 flex flex-col gap-2">{resumable.slice(2).map(resumeRow)}</div>
          </details> : null}
        </section> : null}
        <QuizSetup bank={bank} filters={filters} mode={mode} length={length} count={sessionQuestionCount}
          pending={pending > 0} filterUpdate={filterUpdate} setLength={setLength} setMode={setMode} start={start} />
        {pendingSessions.length ? <p className="text-xs text-muted-foreground">Finish open quizzes to browse Questions.</p> : null}
      </> : null}
      {view === "quiz" && snapshot && session && entry && questionProps ? <QuizReferenceContext.Provider value={leaveForPassage}>{session.done ? <>
        {rewardPreferences.celebrations && celebration?.reward.sessionId === session.id ? <Suspense fallback={null}><LazyQuizCelebration key={session.id} {...celebration} /></Suspense> : null}
        <QuizResults session={session} questions={questions} attempts={snapshot.attempts} onRestart={saveAndLeave} reviewId={origin?.sessionId === session.id ? origin.reviewId : undefined} />
      </> : (
        <QuizQuestionView {...questionProps}
          points={snapshot.attempts.find(a => a.id === `${session.id}:${entry.id}`)?.points ?? 0}
          locked={locked} changeAnswer={changeAnswer} takeOver={() => resume(session)} />
      )}</QuizReferenceContext.Provider> : null}
      {view === "progress" && snapshot ? <Tabs defaultValue="overview" className="min-w-0 gap-3">
        <TabsList aria-label="Quiz progress sections" className="grid w-full min-w-0 grid-cols-2 group-data-horizontal/tabs:h-auto @min-[20rem]:grid-cols-4">
          <TabsTrigger value="overview" className="h-7 min-w-0 after:hidden">Overview</TabsTrigger>
          <TabsTrigger value="mastery" className="h-7 min-w-0 after:hidden">Mastery</TabsTrigger>
          <TabsTrigger value="rewards" className="h-7 min-w-0 after:hidden">Rewards</TabsTrigger>
          <TabsTrigger value="backup" className="h-7 min-w-0 after:hidden">Backup</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="grid min-w-0 gap-3 @2xl:grid-cols-2">
        <Card><CardHeader className="pb-3"><CardTitle>Your learning progress</CardTitle><CardDescription>{objectives.length} available objectives</CardDescription><QuizHelp title="Learning progress"><p>Learned: one correct answer without help. Mastered: correct recall without help in separate sessions at least seven days apart.</p><p>Later mistakes prompt review without removing mastery. Quiz progress is separate from reading progress.</p></QuizHelp></CardHeader><CardContent className="flex flex-col gap-2"><div className="grid grid-cols-3 gap-3">{[[total.learned, "Learned"], [total.mastered, "Mastered"], [total.points, "Points"]].map(([n,label]) => <div key={label}><p className="text-2xl font-semibold">{n}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div><Progress value={100 * total.mastered / objectives.length} aria-label="Available objectives mastered" />{milestone ? <Badge variant="secondary">Milestone: {milestone} objectives learned</Badge> : <p className="text-xs text-muted-foreground">First milestone: 5 learned.</p>}</CardContent></Card>
        <QuizReview objectives={objectives} stats={stats} now={reviewNow} pending={pending > 0} onReview={key => {
          // Recheck at click time: the visible schedule refreshes once a minute.
          const current = quizStats(bank, snapshot.attempts);
          start(bank.questions.filter(q => current.get(q.objective)?.[key]), key === "due" ? "Practice due items" : "Review mistakes", "practice");
        }} />
        <Suspense fallback={<p role="status">Loading completion badges…</p>}><LazyQuizCompletionBadges bank={bank} attempts={snapshot.attempts} /></Suspense>
        </TabsContent>
        <TabsContent value="mastery" className="flex min-w-0 flex-col gap-3">
          <Card size="sm">
            <CardContent>
              <details>
                <summary className="cursor-pointer font-medium">Skills and difficulty</summary>
                <div className="mt-3 grid gap-3 @2xl:grid-cols-2">
                  {[...Object.entries(QUIZ_SKILLS), ...["Easy", "Medium", "Hard"].map(v => [v,v])].map(([key,label]) => {
                    const group = objectives.filter(q => q.skill === key || q.difficulty === key);
                    const learned = group.filter(q => stats.get(q.objective)?.learned).length;
                    const mastered = group.filter(q => stats.get(q.objective)?.mastered).length;
                    return <div key={key}>
                      <p>{label}: {learned} learned · {mastered}/{group.length} mastered</p>
                      <Progress aria-label={`${label} mastery`} value={100 * mastered / group.length} />
                    </div>;
                  })}
                </div>
              </details>
            </CardContent>
          </Card>
        <Suspense fallback={<p role="status">Loading mastery progress…</p>}><LazyQuizMastery bank={bank} stats={stats} pending={pending > 0} onPractice={(selected, label) => {
          const wanted = new Set(selected.map(q => q.objective));
          start(bank.questions.filter(q => wanted.has(q.objective)), label, "practice");
        }} /></Suspense>
        </TabsContent>
        <TabsContent value="rewards" className="flex min-w-0 flex-col gap-3">
        <Suspense fallback={<p role="status">Loading practice rewards…</p>}><LazyQuizRewards bank={bank} attempts={snapshot.attempts} stats={stats} now={reviewNow} /></Suspense>
        </TabsContent>
        <TabsContent value="backup" className="min-w-0">
          <Card><CardHeader className="pb-3"><CardTitle>Manage quiz progress</CardTitle><CardDescription>Saved in this browser. Export before clearing data or switching devices.</CardDescription></CardHeader><CardContent className="flex flex-col gap-4 pb-4">
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void exportData()}><DownloadIcon data-icon="inline-start" />Export progress</Button><Button size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={pending > 0}><UploadIcon data-icon="inline-start" />Import progress</Button><Button size="sm" variant="ghost" disabled={pending > 0} onClick={confirmReset}>Reset quiz progress</Button></div><input ref={inputRef} hidden type="file" accept=".json,application/json" aria-label="Import quiz backup" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
          </CardContent></Card>
        </TabsContent>
      </Tabs> : null}
      {view === "questions" && !pendingSessions.length ? <>
        <Field><FieldLabel htmlFor={`${owner}-question-search`}>Search questions</FieldLabel><Input id={`${owner}-question-search`} value={search} onChange={e => { setSearch(e.target.value); setQuestionPage(0); }} placeholder="Try ephah, creation, or Acts" /></Field>
        <nav aria-label="Question pages" className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-card py-2">
          <p role="status" className="text-sm text-muted-foreground">{matchingQuestions.length ? `Questions ${questionStart + 1}–${questionStart + visibleQuestions.length} of ${matchingQuestions.length}` : "No questions match your search."}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={currentQuestionPage === 0} onClick={() => setQuestionPage(currentQuestionPage - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={currentQuestionPage === lastQuestionPage} onClick={() => setQuestionPage(currentQuestionPage + 1)}>Next</Button>
          </div>
        </nav>
        <ul aria-label="Question results" className="divide-y text-sm">
          {visibleQuestions.map(q => <li key={q.id}>
            <details className="group/question">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3">
                <span className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">{quizScopeLabel(q)} · {q.difficulty} · {QUIZ_KINDS[q.kind]}</span>
                  <span className="font-medium">{q.prompt}</span>
                  <span className="sr-only">Answer and evidence</span>
                </span>
                <ChevronDownIcon className="size-4 shrink-0 group-open/question:rotate-180" />
              </summary>
              <div className="flex flex-col gap-2 pb-3">
                <p className="font-medium">{quizAnswerLabel(q)}</p>
                <p>{q.explanation}</p>
                <QuizEvidence question={q} />
                <p className="text-xs text-muted-foreground">Question ID: {q.id}</p>
              </div>
            </details>
          </li>)}
        </ul>
      </> : null}
      <Dialog open={!!confirmAction} onOpenChange={open => { if (!open) setConfirmAction(null); }}><DialogContent><DialogHeader><DialogTitle>{confirmAction?.title}</DialogTitle><DialogDescription>{confirmAction?.description}</DialogDescription></DialogHeader><DialogFooter><Button size="sm" variant="outline" onClick={() => setConfirmAction(null)}>Cancel</Button><Button size="sm" onClick={() => { const action = confirmAction; setConfirmAction(null); action?.run(); }}>Confirm</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );

  return (
    <section aria-label="Bible quiz" className="flex h-full min-h-0 min-w-0 flex-col">
      <div ref={scroller} data-quiz-scroll className="@container min-h-0 flex-1 overflow-y-auto overscroll-y-contain scroll-pt-14 px-3">
        {content}
      </div>
      {inQuestion && <QuizQuestionActions {...questionProps} finishQuiz={finishQuiz} />}
    </section>
  );
}
