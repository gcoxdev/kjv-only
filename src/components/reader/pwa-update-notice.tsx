import { RefreshCwIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { usePwaLifecycle } from "@/hooks/use-pwa-lifecycle"

type PwaUpdateNoticeProps = {
  onOpenDetails: () => void
}

export function PwaUpdateNotice({ onOpenDetails }: PwaUpdateNoticeProps) {
  const { status, activateUpdate, dismissUpdate } = usePwaLifecycle()

  if (!status.updateAvailable || status.notificationDismissed) {
    return null
  }

  return (
    <section
      aria-label="Application update"
      aria-live="polite"
      className="shrink-0 border-b border-border bg-muted/70 px-3 py-2"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-2">
        <div className="flex items-start gap-2">
          <RefreshCwIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <p className="text-sm text-foreground">
            <span className="font-medium">A new version is ready.</span>{" "}
            Updating reloads all open KJV Only tabs.
          </p>
        </div>
        <div className="flex items-center gap-2 sm:pl-6">
          <Button type="button" variant="ghost" size="sm" onClick={onOpenDetails}>
            Details
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={dismissUpdate}>
            Later
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={status.phase === "activating"}
            onClick={activateUpdate}
          >
            {status.phase === "activating" ? "Updating…" : "Update Now"}
          </Button>
        </div>
      </div>
    </section>
  )
}
