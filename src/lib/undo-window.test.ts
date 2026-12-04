import { UNDO_WINDOW_MS, openUndo, undoIsOpen } from './undo-window';

describe('vote undo window', () => {
  test('a second vote inside the window restarts the full five seconds', () => {
    const first = openUndo(10_000);
    const secondVoteAt = 13_000;
    expect(undoIsOpen(first, secondVoteAt)).toBe(true);

    const second = openUndo(secondVoteAt);
    expect(second.deadlineMs - secondVoteAt).toBe(UNDO_WINDOW_MS);
    expect(undoIsOpen(first, first.deadlineMs)).toBe(false);
    expect(undoIsOpen(second, first.deadlineMs)).toBe(true);
    expect(undoIsOpen(second, second.deadlineMs - 1)).toBe(true);
    expect(undoIsOpen(second, second.deadlineMs)).toBe(false);
  });
});
