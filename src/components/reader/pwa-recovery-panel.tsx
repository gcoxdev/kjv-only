import { useEffect, useState } from "react"
import { ArchiveIcon, Trash2Icon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { usePwaLifecycle } from "@/hooks/use-pwa-lifecycle"

type PwaRecoveryPanelProps = {
  canRefreshCore: boolean
  isRefreshingCore: boolean
  onRefreshCore: () => void | Promise<void>
  onExportNotes?: () => void
  onExportBookmarks?: () => void
}

const PHASE_LABELS = {
  unsupported: "Unsupported",
  disabled: "Disabled in development",
  idle: "Starting",
  registering: "Registering",
  installing: "Preparing update",
  ready: "Ready",
  "update-ready": "Update ready",
  activating: "Activating update",
  error: "Needs attention",
} as const

function formatUpdateCheck(timestamp: number | null) {
  if (timestamp === null) {
    return "Not checked this session"
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp)
}

export function PwaRecoveryPanel({
  canRefreshCore,
  isRefreshingCore,
  onRefreshCore,
  onExportNotes,
  onExportBookmarks,
}: PwaRecoveryPanelProps) {
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const { status, refreshStatus, resetApplication } = usePwaLifecycle()

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  const pwaAvailable = status.phase !== "unsupported" && status.phase !== "disabled"

  return (
    <>
      <Card>
        <CardContent className="divide-y">
          {status.error && <p role="alert" className="pb-3 text-destructive">{status.error}</p>}
          <details className="pb-4">
            <summary className="cursor-pointer font-medium">Troubleshooting</summary>
            <div className="mt-3 flex flex-col items-start gap-3">
              <p className="text-muted-foreground">
                If pages are missing or out of date, reconnect to the internet and download the Bible and study tools again.
              </p>
              <Button
                variant="outline"
                disabled={!canRefreshCore || isRefreshingCore || !status.isOnline}
                onClick={() => void onRefreshCore()}
              >
                <ArchiveIcon />
                {isRefreshingCore ? "Refreshing Core…" : "Refresh Core Files"}
              </Button>
              <p className="text-muted-foreground">
                If the app still won’t load correctly, save a backup of your work before repairing the app cache.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={!onExportNotes} onClick={onExportNotes}>Export Notes</Button>
                <Button variant="outline" disabled={!onExportBookmarks} onClick={onExportBookmarks}>Export Bookmarks</Button>
              </div>
              <Button
                variant="destructive"
                disabled={!pwaAvailable || !status.isOnline || status.isResetting}
                onClick={() => setResetDialogOpen(true)}
              >
                <Trash2Icon />
                Repair App Cache
              </Button>
            </div>
          </details>
          <details className="pt-4">
            <summary className="cursor-pointer font-medium">Technical details</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs [&_dd]:break-all [&_dt]:text-muted-foreground">
              <dt>Connection</dt><dd>{status.isOnline ? "Online" : "Offline"}</dd>
              <dt>Offline service</dt><dd>{status.isControlled ? "Active" : "Inactive"}</dd>
              <dt>Worker state</dt><dd>{PHASE_LABELS[status.phase]}</dd>
              <dt>Last check</dt><dd>{formatUpdateCheck(status.lastUpdateCheck)}</dd>
              <dt>Active cache</dt><dd>{status.activeCacheName ?? "Not active"}</dd>
              <dt>Configured cache</dt><dd>{status.configuredCacheName ?? "Unavailable"}</dd>
              {status.waitingCacheName && <><dt>Waiting cache</dt><dd>{status.waitingCacheName}</dd></>}
              <dt>App caches</dt><dd>{status.appCacheNames.length}</dd>
            </dl>
          </details>
        </CardContent>
      </Card>

      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Repair the app cache?</AlertDialogTitle>
            <AlertDialogDescription>
              KJV Only will remove its cached app files and reload online. This keeps your notes, bookmarks, and offline downloads.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={status.isResetting || !status.isOnline}
              onClick={() => {
                setResetDialogOpen(false)
                void resetApplication()
              }}
            >
              {status.isResetting ? "Repairing…" : "Repair and Reload"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
