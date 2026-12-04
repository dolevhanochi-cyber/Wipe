export const UNDO_WINDOW_MS = 5000;

export type UndoWindow = { deadlineMs: number };

/** Every vote opens a fresh window, including a vote cast while one is already open. */
export function openUndo(votedAtMs: number, windowMs = UNDO_WINDOW_MS): UndoWindow {
  return { deadlineMs: votedAtMs + windowMs };
}

export function undoIsOpen(window: UndoWindow | null, nowMs: number): boolean {
  return window != null && nowMs < window.deadlineMs;
}
