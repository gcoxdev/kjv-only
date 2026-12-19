import { DonatePage } from "@/components/reader/donate-page";
import { HowToGetSavedPage } from "@/components/reader/how-to-get-saved-page";
import { ResourcesPage } from "@/components/reader/resources-page";
import { WelcomeHomePage } from "@/components/reader/welcome-home-page";
import { WhyKJVOnlyPage } from "@/components/reader/why-kjv-only-page";
import { getStaticPage } from "@/lib/static-pages";
import type { ReadingContinuation } from "@/lib/reading-progress";
import type { Book } from "@/types/bible";
import type { StaticPageId } from "@/types/reader";
import { lazy, Suspense, type ReactNode } from "react";

const LazyDownloadPage = lazy(async () => {
  const module = await import("@/components/reader/download-page");
  return { default: module.DownloadPage };
});

const LazyHelpPage = lazy(async () => {
  const module = await import("@/components/reader/help-page");
  return { default: module.HelpPage };
});

type StaticPageProps = {
  books: Book[];
  pageId: StaticPageId | null;
  canInstallPwa?: boolean;
  isPwaInstalled?: boolean;
  onInstallPwa?: () => void | Promise<void>;
  onExportNotes?: () => void;
  onExportBookmarks?: () => void;
  renderPreview?: (reference: string, highlightWord: string) => ReactNode;
  onOpenReference?: (reference: string) => void;
  onCloseSidebar?: () => void;
  onStartTour?: () => void;
  onOpenSearch?: () => void;
  onOpenPage?: (pageId: StaticPageId) => void;
  readingContinuation?: ReadingContinuation | null;
  isReadingProgressReady?: boolean;
  onContinueReading?: (bookIndex: number, chapterIndex: number) => void;
  showWelcomeHomeAtStartup?: boolean;
  onShowWelcomeHomeAtStartupChange?: (checked: boolean) => void;
};

export function StaticPage({
  books,
  pageId,
  canInstallPwa = false,
  isPwaInstalled = false,
  onInstallPwa,
  onExportNotes,
  onExportBookmarks,
  renderPreview,
  onOpenReference,
  onCloseSidebar,
  onStartTour,
  onOpenSearch,
  onOpenPage,
  readingContinuation = null,
  isReadingProgressReady = false,
  onContinueReading,
  showWelcomeHomeAtStartup = true,
  onShowWelcomeHomeAtStartupChange,
}: StaticPageProps) {
  const page = getStaticPage(pageId);

  if (!page) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Page not found.
      </div>
    );
  }

  return (
    <div className={page.id === "download" ? "h-full overflow-y-auto p-3 sm:p-6" : "h-full overflow-y-auto p-6"}>
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {page.content.eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {page.content.eyebrow}
          </p>
        )}
        <div className="flex items-center gap-3">
          <page.icon className="size-5 text-muted-foreground" />
          <h1 className="text-2xl font-semibold tracking-tight">
            {page.content.heading}
          </h1>
        </div>
        <div className="flex flex-col gap-4 text-sm leading-7 text-muted-foreground">
          {page.id !== "saved" &&
          page.id !== "kjv-only" &&
          page.id !== "download" &&
          page.id !== "welcome-home" &&
          page.id !== "help" &&
          page.id !== "resources" &&
          page.id !== "donate"
            ? page.content.paragraphs.map((paragraph, index) => (
                <p key={`${page.id}-paragraph-${index}`}>{paragraph}</p>
              ))
            : null}
          {page.id === "welcome-home" &&
          onStartTour &&
          onOpenSearch &&
          onOpenPage &&
          onContinueReading &&
          renderPreview &&
          onOpenReference &&
          onCloseSidebar &&
          onShowWelcomeHomeAtStartupChange ? (
            <WelcomeHomePage
              books={books}
              onStartTour={onStartTour}
              onOpenSearch={onOpenSearch}
              onOpenPage={onOpenPage}
              readingContinuation={readingContinuation}
              isReadingProgressReady={isReadingProgressReady}
              onContinueReading={onContinueReading}
              renderPreview={renderPreview}
              onOpenReference={onOpenReference}
              onCloseSidebar={onCloseSidebar}
              showAtStartup={showWelcomeHomeAtStartup}
              onShowAtStartupChange={onShowWelcomeHomeAtStartupChange}
            />
          ) : null}
          {page.id === "saved" && renderPreview && onOpenReference && onCloseSidebar ? (
            <HowToGetSavedPage
              books={books}
              renderPreview={renderPreview}
              onOpenReference={onOpenReference}
              onCloseSidebar={onCloseSidebar}
            />
          ) : null}
          {page.id === "kjv-only" &&
          renderPreview &&
          onOpenReference &&
          onCloseSidebar ? (
            <WhyKJVOnlyPage
              renderPreview={renderPreview}
              onOpenReference={onOpenReference}
              onCloseSidebar={onCloseSidebar}
            />
          ) : null}
          {page.id === "download" ? (
            <Suspense fallback={<p role="status">Loading downloads…</p>}>
              <LazyDownloadPage
                books={books}
                canInstallPwa={canInstallPwa}
                isPwaInstalled={isPwaInstalled}
                onInstallPwa={onInstallPwa}
                onExportNotes={onExportNotes}
                onExportBookmarks={onExportBookmarks}
              />
            </Suspense>
          ) : null}
          {page.id === "help" ? (
            <Suspense
              fallback={
                <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">
                  Loading Help...
                </div>
              }
            >
              <LazyHelpPage />
            </Suspense>
          ) : null}
          {page.id === "resources" ? <ResourcesPage /> : null}
          {page.id === "donate" && renderPreview && onOpenReference && onCloseSidebar ? (
            <DonatePage
              books={books}
              renderPreview={renderPreview}
              onOpenReference={onOpenReference}
              onCloseSidebar={onCloseSidebar}
            />
          ) : null}
          {page.id !== "saved" &&
          page.id !== "kjv-only" &&
          page.id !== "download" &&
          page.id !== "welcome-home" &&
          page.id !== "help" &&
          page.id !== "resources" &&
          page.id !== "donate" &&
          page.content.links ? (
            <div className="flex flex-col gap-3 pt-2">
              {page.content.links.map((link) => (
                <div
                  key={`${page.id}-${link.href ?? link.label}`}
                  className="rounded-lg border border-border/70 bg-card/70 p-3"
                >
                  {link.href ? (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-medium text-foreground underline underline-offset-4"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <p className="text-sm font-medium text-foreground">
                      {link.label}
                    </p>
                  )}
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {link.description}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
