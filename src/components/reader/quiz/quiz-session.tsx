import { useLayoutEffect, useRef } from "react";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, CircleMinusIcon, CircleXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { gradeQuizEntry, hasQuizAnswer, QUIZ_KINDS, QUIZ_SKILLS, quizAnswerLabel, quizPreviousChoiceEdition } from "@/lib/quiz/engine";
import type { QuizAction, QuizAnswer, QuizAttempt, QuizEntry, QuizQuestion, QuizSession } from "@/lib/quiz/types";
import { cn } from "@/lib/utils";
import { QuizAnswerControls, QuizEvidence } from "./quiz-controls";
import { QuizHelp } from "./quiz-help";

function response(entry: QuizEntry) {
  return Array.isArray(entry.answer) ? entry.answer.join(" → ") : entry.answer;
}

function Feedback({ q, entry, points }: { q: QuizQuestion; entry: QuizEntry; points: number }) {
  const correct = gradeQuizEntry(q, entry), edition = quizPreviousChoiceEdition(q, entry.choices);
  const submitted = response(entry);
  return <section aria-label="Answer feedback" className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted/50 p-3 text-sm wrap-anywhere">
    <p role="status" className={cn("font-medium", correct && "text-success")}>
      {entry.skipped ? "Skipped" : correct ? edition ? "Credit preserved" : "Correct" : "Review the answer"}
      {entry.assisted ? " · Assisted" : ""}{points > 0 ? ` · +${points} points` : ""}
    </p>
    {edition ? <p>Question corrected: {edition.correction} This saved quiz keeps its original grading and earned progress.</p> : null}
    {!entry.skipped && submitted !== quizAnswerLabel(q) ? <p><strong>Your answer:</strong> {submitted}</p> : null}
    <p><strong>{edition ? "Corrected answer:" : "Answer:"}</strong> {quizAnswerLabel(q)}</p>
    <p>{q.explanation}</p>
    {!entry.skipped && Array.isArray(entry.answer) && Array.isArray(q.answer) ? <p className="text-xs text-muted-foreground">{entry.answer.filter((a, i) => a === q.answer[i]).length} of {q.answer.length} positions correct. Full correctness is required for this objective.</p> : null}
    <QuizEvidence question={q} />
    {entry.assisted ? <p className="text-xs text-muted-foreground">Assisted practice does not earn unassisted learning or mastery credit.</p> : null}
  </section>;
}

function QuizHint({ question, entry }: { question: QuizQuestion; entry: QuizEntry }) {
  const hint = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    hint.current?.scrollIntoView({ block: "nearest" });
  }, [entry.help]);
  const previous = quizPreviousChoiceEdition(question, entry.choices);
  return <div ref={hint} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
    <p role="status">Assisted practice{entry.help === "answer" ? ` · ${previous ? "Original saved answer: " : ""}${previous?.answer ?? quizAnswerLabel(question)}` : " · Read the cited passage for help."}</p>
    {entry.help === "answer" && previous ? <p>This saved answer has been corrected: {quizAnswerLabel(question)}. {previous.correction}</p> : null}
    <QuizEvidence question={question} />
  </div>;
}

type QuestionProps = {
  session: QuizSession;
  question: QuizQuestion;
  answer: QuizAnswer;
  disabled: boolean;
  mutate: (action: QuizAction) => void;
};

type QuestionViewProps = QuestionProps & {
  locked: boolean;
  points: number;
  changeAnswer: (value: QuizAnswer) => void;
  takeOver: () => void;
};

export function QuizQuestionView({ session, question, answer, points, disabled, locked, changeAnswer, mutate, takeOver }: QuestionViewProps) {
  const entry = session.entries[session.index];
  const prompt = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    prompt.current?.focus({ preventScroll: true });
  }, [entry.id, entry.submitted]);

  return <>
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="text-sm font-medium">{session.label.replace(/ · reading quiz$/, "")} · Question {session.index + 1} of {session.entries.length}</p>
        <span className="text-xs text-muted-foreground capitalize">{session.mode}</span>
      </div>
      <Progress value={100 * session.entries.filter(e => e.submitted).length / session.entries.length} aria-label="Quiz completion" />
    </div>
    {locked ? <div role="status" className="flex flex-col gap-2 rounded-lg border p-3">
      <p>This session is open in another view. Your answers are protected.</p>
      <Button variant="outline" onClick={takeOver}>Take over</Button>
    </div> : null}
    <Card className="overflow-visible pt-2 pb-0">
      <CardHeader className="items-center gap-0 pb-2">
        <CardDescription>{QUIZ_KINDS[question.kind]} · <span>{question.difficulty}</span></CardDescription>
        <QuizHelp title="Question details">
          <p>{QUIZ_SKILLS[question.skill]} · {question.id}</p>
          <p>{session.mode === "practice" ? "Hints and revealed answers mark this attempt as assisted." : "Feedback appears after finishing the assessment."}</p>
        </QuizHelp>
        <CardTitle className="col-span-full">
          <h3 ref={prompt} tabIndex={-1} className="text-lg leading-snug outline-none">{question.prompt}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-2 pb-3">
        {entry.submitted ? session.mode === "practice" ? (
          <Feedback q={question} entry={entry} points={points} />
        ) : (
          <div role="status" className="flex flex-col gap-1 wrap-anywhere">
            <p>{entry.skipped ? "Skipped" : <>Your answer: {response(entry)}</>}</p>
            <p className="text-muted-foreground">Answer saved. Feedback appears after finishing the assessment.</p>
          </div>
        ) : null}
        {!entry.submitted || question.kind === "map" ? (
          <QuizAnswerControls key={entry.id} question={question} entry={entry} answer={answer} disabled={entry.submitted || locked} onChange={changeAnswer} />
        ) : null}
        {session.mode === "practice" && !entry.submitted ? <>
          <div className="flex flex-wrap items-center justify-center gap-1 @sm:gap-3">
            <Button size="sm" className="min-h-9" variant="ghost" disabled={disabled} onClick={() => mutate({ type: "help", qid: entry.id, help: "passage" })}>Read passage / hint</Button>
            <Button size="sm" className="min-h-9" variant="ghost" disabled={disabled} onClick={() => mutate({ type: "help", qid: entry.id, help: "answer" })}>Reveal answer</Button>
          </div>
          {entry.help !== "none" ? <QuizHint question={question} entry={entry} /> : null}
        </> : null}
      </CardContent>
    </Card>
  </>;
}

export function QuizQuestionActions({ session, question, answer, disabled, mutate, finishQuiz }: QuestionProps & { finishQuiz: () => void }) {
  const entry = session.entries[session.index];
  const last = session.index === session.entries.length - 1;
  const next = () => {
    const index = last ? session.entries.findIndex(e => !e.submitted) : session.index + 1;
    if (index < 0) finishQuiz();
    else mutate({ type: "navigate", index });
  };

  return (
    <nav aria-label="Quiz question actions" className="@container shrink-0 border-t bg-card px-3 py-2">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2">
        <Button aria-label="Previous" className="min-h-10" variant="outline" disabled={disabled || session.index === 0} onClick={() => mutate({ type: "navigate", index: session.index - 1 })}>
          <ChevronLeftIcon /><span className="hidden @sm:inline">Previous</span>
        </Button>
        {entry.submitted ? (
          <Button className="ml-auto min-h-10 min-w-28" disabled={disabled} onClick={next}>
            {last ? "Finish quiz" : "Next"}<ChevronRightIcon data-icon="inline-end" />
          </Button>
        ) : <>
          <Button className="ml-auto min-h-10" variant="ghost" disabled={disabled} onClick={() => mutate({ type: "submit", qid: entry.id, answer, skip: true })}>Skip</Button>
          <Button className="min-h-10 px-4" disabled={disabled || !hasQuizAnswer(question, answer)} onClick={() => mutate({ type: "submit", qid: entry.id, answer })}>Submit answer</Button>
        </>}
      </div>
    </nav>
  );
}

export function QuizResults({ session, questions, attempts, onRestart, reviewId }: {
  session: QuizSession;
  questions: Map<string, QuizQuestion>;
  attempts: QuizAttempt[];
  onRestart: () => void;
  reviewId?: string;
}) {
  const points = new Map(attempts.filter(a => a.session === session.id).map(a => [a.qid, a.points]));
  const results = session.entries.map(entry => {
    const question = questions.get(entry.id)!;
    return { entry, question, correct: gradeQuizEntry(question, entry) };
  });
  return <>
    <Card>
      <CardHeader>
        <CardTitle>Session complete</CardTitle>
        <CardDescription>{session.label} · {session.mode}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div>
          <p className="text-2xl font-semibold">{results.filter(r => r.correct).length} / {results.length} correct</p>
          <p className="text-sm text-muted-foreground">{session.entries.filter(e => e.assisted).length} assisted · +{[...points.values()].reduce((sum, n) => sum + n, 0)} points</p>
        </div>
        <Button className="min-h-10" onClick={onRestart}>Start another quiz</Button>
      </CardContent>
    </Card>
    <section aria-label="Review answers" className="divide-y text-sm">
      {results.map(({ entry, question, correct }, i) => {
        const Icon = entry.skipped ? CircleMinusIcon : correct ? CircleCheckIcon : CircleXIcon;
        return <details key={entry.id} open={entry.id === reviewId} className="group/result py-1">
          <summary className="flex cursor-pointer list-none items-start gap-2 py-2">
            <Icon className={cn("mt-0.5 size-4 shrink-0", correct && "text-success")} />
            <span className="sr-only">{entry.skipped ? "Skipped" : correct ? "Correct" : "Incorrect"}</span>
            <span>{i + 1}. {question.prompt}</span>
            <ChevronDownIcon className="mt-0.5 ml-auto size-4 shrink-0 group-open/result:rotate-180" />
          </summary>
          <Feedback q={question} entry={entry} points={points.get(entry.id) ?? 0} />
        </details>;
      })}
    </section>
  </>;
}
