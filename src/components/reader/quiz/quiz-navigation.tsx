import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ArrowLeftIcon, GraduationCapIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { chapterProgressKey } from "@/lib/reader-view";
import { readChapterQuizSessions, subscribeQuiz } from "@/lib/quiz/database";
import type { QuizReadingRequest, QuizSnapshot } from "@/lib/quiz/types";
import { ReaderControlTooltip } from "../reader-control-tooltip";

export type QuizResumeRequest = {
  sessionId: string;
  bookIndex: number;
  chapterIndex: number;
  reviewId?: string;
  scrollTop?: number;
};
export type QuizDialogRequest = QuizReadingRequest | QuizResumeRequest;

type Passage = {
  sidebar: boolean;
  resume: QuizResumeRequest;
  number: number;
  total: number;
};

type Navigation = {
  sessions: Map<string, QuizResumeRequest>;
  passage: Passage | null;
  sidebarVisible: boolean;
  leaveForPassage: (passage: Passage) => void;
  returnToQuiz: (request: QuizResumeRequest) => void;
  dismiss: () => void;
};
const NavigationContext = createContext<Navigation | null>(null);
export const QuizReferenceContext = createContext<((questionId: string) => void) | null>(null);
export function useQuizNavigation() { return useContext(NavigationContext); }

function useChapterSessions() {
  const [sessions, setSessions] = useState(new Map<string, QuizResumeRequest>());
  useEffect(() => {
    let version = 0;
    const refresh = async (snapshot?: QuizSnapshot) => {
      const current = ++version;
      try {
        const chapters = await readChapterQuizSessions(snapshot);
        if (version !== current) return;
        const next = new Map(chapters.map(chapter => [chapterProgressKey(chapter.bookIndex, chapter.chapterIndex), chapter]));
        setSessions(old => {
          if (old.size !== next.size) return next;
          for (const [key, request] of next) {
            if (old.get(key)?.sessionId !== request.sessionId) return next;
          }
          return old;
        });
      } catch {
        // The quiz workspace reports unavailable storage. Reading still works.
        if (version === current) setSessions(new Map());
      }
    };
    void refresh();
    const unsubscribe = subscribeQuiz(refresh);
    return () => { version++; unsubscribe(); };
  }, []);
  return sessions;
}

export function QuizNavigationProvider({ children, sidebarAvailable, sidebarQuiz, showSidebarQuiz, setDialog }: {
  children: ReactNode;
  sidebarAvailable: boolean;
  sidebarQuiz: boolean;
  showSidebarQuiz: () => void;
  setDialog: (request: QuizDialogRequest | null) => void;
}) {
  const { isMobile, open, openMobile, setOpen, setOpenMobile } = useSidebar();
  const [passage, setPassage] = useState<Passage | null>(null);
  const sessions = useChapterSessions();
  const sidebarVisible = sidebarQuiz && (isMobile ? openMobile : open);
  const dismiss = () => setPassage(null);
  const leaveForPassage = (next: Passage) => {
    // A docked quiz stays visible beside the passage and keeps its active session.
    if (next.sidebar && !isMobile) return;
    setPassage(next);
    if (next.sidebar) setOpenMobile(false);
    else setDialog(null);
  };
  const returnToQuiz = (request: QuizResumeRequest) => {
    if (sidebarAvailable && passage?.sidebar && passage.resume.sessionId === request.sessionId) {
      // The sidebar consumes this request on mount, including after a mobile sheet closes.
      showSidebarQuiz();
      if (isMobile) setOpenMobile(true);
      else setOpen(true);
    } else {
      dismiss();
      setDialog(request);
    }
  };
  return <NavigationContext.Provider value={{ sessions, passage, sidebarVisible, leaveForPassage, returnToQuiz, dismiss }}>
    {children}
  </NavigationContext.Provider>;
}

export function QuizReturnButton() {
  const navigation = useQuizNavigation();
  const passage = navigation?.passage;
  if (!navigation || !passage || (passage.sidebar && navigation.sidebarVisible)) return null;
  return (
    <div data-quiz-return className="absolute bottom-14 left-1/2 z-20 flex -translate-x-1/2 items-center rounded-full border bg-background p-1 shadow-lg">
      <Button size="lg" className="min-h-10 rounded-full" onClick={() => navigation.returnToQuiz(passage.resume)}>
        <ArrowLeftIcon /> Return to quiz <span className="text-xs tabular-nums">· {passage.number} of {passage.total}</span>
      </Button>
      <Button variant="ghost" size="icon" className="mx-0.5 rounded-full" aria-label="Hide return to quiz" onClick={navigation.dismiss}>
        <XIcon />
      </Button>
    </div>
  );
}

export function ResumeQuizButton({ chapterKey }: { chapterKey: string }) {
  const navigation = useQuizNavigation();
  const request = navigation?.sessions.get(chapterKey);
  if (!navigation || !request || navigation.passage?.resume.sessionId === request.sessionId) return null;
  return (
    <ReaderControlTooltip label="Resume quiz">
      <Button size="sm" variant="outline" data-quiz-resume aria-label="Resume quiz" onClick={() => navigation.returnToQuiz(request)}>
        <GraduationCapIcon />
        <span className="hidden @min-[19rem]/toolbar:inline">Resume quiz</span>
      </Button>
    </ReaderControlTooltip>
  );
}
