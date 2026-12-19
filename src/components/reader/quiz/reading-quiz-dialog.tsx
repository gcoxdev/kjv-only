import { DialogDismissButton } from "@/components/reader/dialog-dismiss-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BIBLE_BOOKS } from "@/lib/bible-books";
import type { QuizDialogRequest } from "./quiz-navigation";
import { QuizPage } from "./quiz-page";

export function ReadingQuizDialog({ request, readChapters, onClose }: { request: QuizDialogRequest; readChapters: ReadonlySet<string>; onClose: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent
      showCloseButton={false}
      className="flex h-[100dvh] max-h-[56rem] min-h-0 max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:rounded-xl"
    >
      <DialogHeader className="min-h-12 shrink-0 justify-center border-b py-3 pr-12 pl-4"><DialogTitle>Quiz after reading</DialogTitle><DialogDescription className="sr-only">Quizzes are optional. Return to reading whenever you like.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1">
        <QuizPage
          initialBook={BIBLE_BOOKS[request.bookIndex].name}
          initialChapter={request.chapterIndex + 1}
          readingRequest={"mode" in request ? request : undefined}
          resumeRequest={"sessionId" in request ? request : undefined}
          readingChapters={readChapters}
          onFinishReading={onClose}
        />
      </div>
      <DialogDismissButton onClose={onClose} />
    </DialogContent>
  </Dialog>;
}
