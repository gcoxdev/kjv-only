import { useId, useMemo } from "react";
import { ChevronDownIcon, SlidersHorizontalIcon, TrophyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { BIBLE_BOOKS } from "@/lib/bible-books";
import { QUIZ_KINDS, QUIZ_SKILLS } from "@/lib/quiz/engine";
import type { QuizBank, QuizFilters, QuizQuestion, QuizSession } from "@/lib/quiz/types";
import { cn } from "@/lib/utils";
import { QuizSelect } from "./quiz-controls";
import { QuizHelp } from "./quiz-help";

const item = (value: string) => ({ value, label: value });
const scopes = [
  { value: "chapter", label: "Chapter" }, { value: "book", label: "Book" },
  { value: "OT", label: "Old Testament" }, { value: "NT", label: "New Testament" },
  { value: "bible", label: "Whole Bible" },
];
const modes = [
  { value: "practice", label: "Practice · immediate feedback" },
  { value: "assessment", label: "Assessment · feedback at end" },
];
const sets = [{ value: "all", label: "All available questions" }, { value: "connections", label: "Broader connections" }];
const skills = [{ value: "all", label: "All skills" }, ...Object.entries(QUIZ_SKILLS).map(([value, label]) => ({ value, label }))];
const difficulties = [{ value: "all", label: "Mixed difficulty" }, ...["Easy", "Medium", "Hard"].map(item)];
const lengths = [5, 10, 20, 30].map(n => item(String(n)));

type SetupProps = {
  bank: QuizBank;
  filters: QuizFilters;
  mode: QuizSession["mode"];
  length: string;
  count: number;
  pending: boolean;
  filterUpdate: (patch: Partial<QuizFilters>) => void;
  setLength: (length: string) => void;
  setMode: (mode: QuizSession["mode"]) => void;
  start: (questions?: QuizQuestion[], label?: string, mode?: QuizSession["mode"]) => void;
};

export function QuizSetup({ bank, filters, mode, length, count, pending, filterUpdate, setLength, setMode, start }: SetupProps) {
  const readId = useId();
  const formats = useMemo(() => {
    const kinds = new Set(bank.questions.filter(q => !q.practiceSet).map(q => q.kind));
    return [{ value: "all", label: "All formats" }, ...Object.entries(QUIZ_KINDS).filter(([kind]) => kinds.has(kind as QuizQuestion["kind"])).map(([value, label]) => ({ value, label }))];
  }, [bank]);
  const selected = [
    filters.skill !== "all" && QUIZ_SKILLS[filters.skill],
    filters.format && filters.format !== "all" && QUIZ_KINDS[filters.format],
    filters.difficulty !== "all" && filters.difficulty,
    filters.readOnly && "Read chapters only",
  ].filter(Boolean);
  const chapterCount = BIBLE_BOOKS[bank.books.indexOf(filters.book)]?.chapterCount ?? 1;
  return <>
    <Card className="overflow-visible">
      <CardHeader className="items-center pb-2">
        <CardTitle>Start a quiz</CardTitle>
        <QuizHelp title="Quiz setup">
          <p>Skill selects what you study. Question format selects how you answer. All filters apply together.</p>
          <p>Broader connections includes questions linking chapters or books. Quizzes are untimed and save automatically.</p>
        </QuizHelp>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 pb-2">
        <FieldGroup className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-x-3 gap-y-2 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem]">
          <QuizSelect label="Scope" value={filters.scope} items={scopes} onChange={scope => filterUpdate({ scope: scope as QuizFilters["scope"] })} />
          <QuizSelect className="@xl:order-last" label="Questions" value={length} items={lengths} onChange={setLength} />
          {filters.scope === "chapter" || filters.scope === "book" ? (
            <QuizSelect className={cn(filters.scope === "book" && "col-span-full @xl:col-span-2")} label="Book" value={filters.book} items={bank.books.map(item)} onChange={book => filterUpdate({ book, chapter: 1 })} />
          ) : null}
          {filters.scope === "chapter" ? (
            <QuizSelect label="Chapter" value={String(filters.chapter)} items={Array.from({ length: chapterCount }, (_, i) => item(String(i + 1)))} onChange={chapter => filterUpdate({ chapter: Number(chapter) })} />
          ) : (
            <QuizSelect className={cn("col-span-full", filters.scope !== "book" && "@xl:col-span-2")} label="Question set" value={filters.content ?? "all"} items={sets} onChange={content => filterUpdate({ content: content as QuizFilters["content"] })} />
          )}
          <QuizSelect className="col-span-full @xl:col-span-2" label="Mode" value={mode} items={modes} onChange={value => setMode(value as QuizSession["mode"])} />
        </FieldGroup>
        <details className="group/filters">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium">
            <SlidersHorizontalIcon className="size-4 shrink-0" />
            Filters
            <span className="text-xs font-normal text-muted-foreground">{selected.length ? selected.join(" · ") : "Skill, format, difficulty, read chapters"}</span>
            <ChevronDownIcon className="ml-auto size-4 shrink-0 group-open/filters:rotate-180" />
          </summary>
          <FieldGroup className="grid gap-3 pt-1 pb-2 @lg:grid-cols-2">
            <QuizSelect label="Skill" value={filters.skill} items={skills} onChange={skill => filterUpdate({ skill: skill as QuizFilters["skill"] })} />
            <QuizSelect label="Question format" value={filters.format ?? "all"} items={formats} onChange={format => filterUpdate({ format: format as QuizFilters["format"] })} />
            <QuizSelect label="Difficulty" value={filters.difficulty} items={difficulties} onChange={difficulty => filterUpdate({ difficulty: difficulty as QuizFilters["difficulty"] })} />
            <Field orientation="horizontal">
              <FieldLabel htmlFor={readId}>Only chapters marked read</FieldLabel>
              <Switch id={readId} checked={filters.readOnly} onCheckedChange={readOnly => filterUpdate({ readOnly })} />
            </Field>
            {selected.length ? <Button className="justify-self-start" size="sm" variant="ghost" onClick={() => filterUpdate({ skill: "all", format: "all", difficulty: "all", readOnly: false })}>Clear filters</Button> : null}
          </FieldGroup>
        </details>
      </CardContent>
      <CardFooter className="sticky bottom-0 z-10 justify-between gap-2 bg-secondary py-3">
        <p role="status" className="text-sm text-muted-foreground">{count ? `Up to ${count} question${count === 1 ? "" : "s"}.` : "No questions match. Broaden your filters."}</p>
        <Button className="min-h-10 px-5" disabled={!count || pending} onClick={() => start()}>Start quiz</Button>
      </CardFooter>
    </Card>
    <details className="group/challenges rounded-xl border px-4 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3">
        <TrophyIcon className="size-5 shrink-0 text-muted-foreground" />
        <span className="flex flex-col font-medium">Optional challenges<span className="text-xs font-normal text-muted-foreground">Verse memory and book ordering</span></span>
        <ChevronDownIcon className="ml-auto size-4 shrink-0 group-open/challenges:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2 pb-4">
        <p className="text-muted-foreground">Whole-Bible practice ignores filters and counts toward progress and reviews. Verse memory uses your question count.</p>
        <Button size="lg" variant="outline" disabled={pending} onClick={() => start(bank.questions.filter(q => q.practiceSet === "memory"), "Verse memory", "practice")}>Practice verse memory</Button>
        <p className="pt-1">Arrange the books in KJV order.</p>
        <div className="grid gap-2 @2xl:grid-cols-3">
          {([["ot", "Old Testament · 39 books"], ["nt", "New Testament · 27 books"], ["bible", "Whole Bible · 66 books"]] as const).map(([scope, label]) =>
            <Button key={scope} className="h-auto min-h-9 whitespace-normal" variant="outline" disabled={pending} onClick={() => start(bank.questions.filter(q => q.id === `book-order-${scope}`), label, "practice")}>{label}</Button>
          )}
        </div>
      </div>
    </details>
  </>;
}
