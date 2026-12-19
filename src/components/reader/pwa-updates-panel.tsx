import { useEffect, useState } from "react"
import { RefreshCwIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardTitle } from "@/components/ui/card"
import { usePwaLifecycle } from "@/hooks/use-pwa-lifecycle"
import { appUpdates, newUpdates, readWorkerUpdates, type AppUpdate } from "@/lib/app-updates"
import { getWaitingServiceWorker } from "@/lib/register-sw"

const releaseDate = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" })

function UpdateList({ entries }: { entries: AppUpdate[] }) {
  return (
    <ol className="divide-y">
      {entries.map(entry => (
        <li key={entry.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
          <div>
            <time className="text-xs text-muted-foreground" dateTime={entry.date}>
              {releaseDate.format(new Date(entry.date))}
            </time>
            <h3 className="text-base font-semibold leading-snug">{entry.title}</h3>
          </div>
          <ul className="list-disc space-y-1 pl-5 leading-6 text-muted-foreground marker:text-primary">
            {entry.changes.map(change => <li key={change}>{change}</li>)}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function UpdateHistory({ waiting }: { waiting: ServiceWorker | null }) {
  const [history, setHistory] = useState<{
    worker: ServiceWorker
    installed: AppUpdate[]
    upcoming: AppUpdate[] | null
  } | null>(null)

  useEffect(() => {
    if (!waiting) return
    let cancelled = false
    void Promise.all([
      readWorkerUpdates(navigator.serviceWorker.controller),
      readWorkerUpdates(waiting),
    ]).then(([active, incoming]) => {
      if (cancelled) return
      const installed = active ?? appUpdates
      setHistory({ worker: waiting, installed, upcoming: incoming && newUpdates(installed, incoming) })
    })
    return () => { cancelled = true }
  }, [waiting])

  const current = history?.worker === waiting ? history : null
  return (
    <>
      {waiting && (
        <section aria-label="What’s in this update" className="space-y-3">
          <h2 className="text-base font-semibold">What’s in this update</h2>
          {!current ? <p role="status">Loading update notes…</p>
            : !current.upcoming ? <p>Notes for this update are unavailable. You can still update when you’re ready.</p>
            : !current.upcoming.length ? <p>No additional changes were listed for this update.</p>
            : <UpdateList entries={current.upcoming} />}
        </section>
      )}
      {(!waiting || current) && (
        <section aria-label="Update history" className="space-y-3">
          <h2 className="text-base font-semibold">Update history</h2>
          <UpdateList entries={current?.installed ?? appUpdates} />
        </section>
      )}
    </>
  )
}

export function PwaUpdatesPanel() {
  const { status, activateUpdate, checkForUpdate, refreshStatus } = usePwaLifecycle()
  const available = status.phase !== "unsupported" && status.phase !== "disabled"
  const waiting = status.updateAvailable ? getWaitingServiceWorker() : null
  const updating = status.phase === "activating"

  useEffect(() => { void refreshStatus() }, [refreshStatus])

  const message = !available ? "Automatic updates are unavailable in this browser."
    : status.updateAvailable ? "Updating reloads all open KJV Only tabs."
    : status.phase === "installing" ? "Preparing your update…"
    : !status.isOnline ? "Connect to the internet to check for updates."
    : status.isCheckingForUpdate ? "Checking for a newer version…"
    : status.error ? null
    : status.lastUpdateCheck ? `You’re up to date. Last checked ${new Date(status.lastUpdateCheck).toLocaleString()}`
    : "Check for a newer version of KJV Only."

  return (
    <Card>
      <CardContent className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex-1 basis-52">
            <CardTitle className="text-base">{status.updateAvailable ? "Update ready" : "App updates"}</CardTitle>
            {message && <p role="status" className="mt-1 text-sm leading-5 text-muted-foreground">{message}</p>}
          </div>
          {status.updateAvailable ? (
            <Button disabled={updating} onClick={activateUpdate}>
              <RefreshCwIcon />{updating ? "Updating…" : "Update and Reload"}
            </Button>
          ) : (
            <Button variant="outline" disabled={!available || !status.isOnline || status.isCheckingForUpdate || status.phase === "installing"}
              onClick={() => void checkForUpdate()}>
              <RefreshCwIcon />{status.isCheckingForUpdate ? "Checking…" : "Check for Updates"}
            </Button>
          )}
        </div>
        {status.error && <p role="alert" className="text-sm text-destructive">{status.error}</p>}
        <UpdateHistory waiting={waiting} />
      </CardContent>
    </Card>
  )
}
