import type { QuizReadingFlow, QuizSession, QuizSnapshot } from "./types";

const DATABASE = "kjv-only-quiz-v1";
let database: Promise<IDBDatabase> | undefined;
export function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = () => { for (const name of ["sessions", "attempts", "readingFlows"]) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: "id" }); };
    request.onerror = () => reject(new Error("Quiz storage is unavailable. Your existing data has not been changed."));
    request.onblocked = () => reject(new Error("Close other app windows and retry opening quiz storage."));
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); database = undefined; }; resolve(db); };
  }).catch(error => { database = undefined; throw error; });
}
type QuizListener = (snapshot?: QuizSnapshot) => void;
const listeners = new Set<QuizListener>();
const channel = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(DATABASE) : null;
function notify(snapshot?: QuizSnapshot) { for (const listener of listeners) listener(snapshot); }
channel?.addEventListener("message", () => notify());
export function subscribeQuiz(listener: QuizListener) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function readStore<T>(store: IDBObjectStore): Promise<T[]> { return new Promise((resolve, reject) => { const request = store.getAll(); request.onsuccess = () => resolve(request.result as T[]); request.onerror = () => reject(request.error); }); }

export function notifyQuizChange(snapshot: QuizSnapshot) {
  notify(snapshot);
  channel?.postMessage("changed");
}

// The reader toolbar needs only active chapter sessions, without the question
// bank, the grading engine, or the full attempt history.
async function readReadingProgress() {
  const db = await openDatabase();
  const tx = db.transaction(["sessions", "readingFlows"], "readonly");
  const [sessions, flows] = await Promise.all([
    readStore<QuizSession>(tx.objectStore("sessions")),
    readStore<QuizReadingFlow>(tx.objectStore("readingFlows")),
  ]);
  return { sessions, readingFlows: flows };
}

// Reuse local commits, including individual keystrokes in a text answer.
// A change from another window carries no data, so read it from IndexedDB.
export async function readChapterQuizSessions(snapshot?: QuizSnapshot) {
  const { sessions, readingFlows = [] } = snapshot ?? await readReadingProgress();
  const pending = new Set(sessions.filter(session => !session.done).map(session => session.id));
  const result = [];
  for (const flow of readingFlows) {
    if (flow.closed) continue;
    const step = flow.steps.find(step => !step.skipped && (!step.sessionId || pending.has(step.sessionId)));
    if (step?.sessionId) {
      result.push({ bookIndex: flow.bookIndex, chapterIndex: flow.chapterIndex, sessionId: step.sessionId });
    }
  }
  return result;
}
