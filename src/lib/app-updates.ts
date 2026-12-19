import updates from "@/data/app-updates.json"

export type AppUpdate = (typeof updates)[number]
export const appUpdates = updates

export function isUpdateHistory(value: unknown): value is AppUpdate[] {
  return Array.isArray(value) && value.length > 0 && value.every(entry =>
    entry && typeof entry.id === "string" && entry.id.trim() &&
    typeof entry.title === "string" && entry.title.trim() &&
    typeof entry.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    Number.isFinite(Date.parse(entry.date)) &&
    Array.isArray(entry.changes) && entry.changes.length > 0 &&
    entry.changes.every((change: unknown) => typeof change === "string" && change.trim())
  )
}

export function newUpdates(installed: AppUpdate[], incoming: AppUpdate[]) {
  const known = new Set(installed.map(update => update.id))
  return incoming.filter(update => !known.has(update.id))
}

// Read from the actual worker. The server may already be serving a later build.
export function readWorkerUpdates(worker: ServiceWorker | null): Promise<AppUpdate[] | null> {
  if (!worker || typeof MessageChannel === "undefined") return Promise.resolve(null)
  return new Promise(resolve => {
    const channel = new MessageChannel()
    const finish = (notes: AppUpdate[] | null) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(notes)
    }
    // Earlier versions do not answer this message.
    const timer = setTimeout(() => finish(null), 2000)
    channel.port1.onmessage = ({ data }) => finish(isUpdateHistory(data) ? data : null)
    channel.port1.onmessageerror = () => finish(null)
    try {
      worker.postMessage({ type: "KJV_ONLY_RELEASE_NOTES" }, [channel.port2])
    } catch {
      finish(null)
    }
  })
}
