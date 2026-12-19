import { describe, expect, it, vi } from "vitest"
import { appUpdates, isUpdateHistory, newUpdates, readWorkerUpdates } from "@/lib/app-updates"

describe("app update notes", () => {
  it("ships valid, newest-first notes with unique stable IDs", () => {
    expect(isUpdateHistory(appUpdates)).toBe(true)
    expect(new Set(appUpdates.map(entry => entry.id)).size).toBe(appUpdates.length)
    const dates = appUpdates.map(entry => entry.date)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  it("includes skipped releases, even on the same date, without repeating installed entries", () => {
    const installed = [appUpdates[0]]
    const first = { ...appUpdates[0], id: "first" }
    const second = { ...appUpdates[0], id: "second" }
    expect(newUpdates(installed, [second, first, ...installed])).toEqual([second, first])
    expect(newUpdates(installed, installed)).toEqual([])
  })

  it("reads the waiting version without activating it", async () => {
    const postMessage = vi.fn((_message: unknown, [port]: MessagePort[]) => port.postMessage(appUpdates))
    const worker = { postMessage } as unknown as ServiceWorker
    await expect(readWorkerUpdates(worker)).resolves.toEqual(appUpdates)
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "KJV_ONLY_RELEASE_NOTES" }, expect.any(Array))
  })

  it("handles unavailable, invalid, and older workers", async () => {
    await expect(readWorkerUpdates(null)).resolves.toBeNull()
    const invalid = { postMessage: (_message: unknown, [port]: MessagePort[]) => port.postMessage([{}]) }
    await expect(readWorkerUpdates(invalid as unknown as ServiceWorker)).resolves.toBeNull()
    vi.useFakeTimers()
    try {
      const pending = readWorkerUpdates({ postMessage: vi.fn() } as unknown as ServiceWorker)
      vi.advanceTimersByTime(2000)
      await expect(pending).resolves.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
