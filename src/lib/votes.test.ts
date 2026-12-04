import { applyCounters, canCastVote } from './votes';

describe('vote rules', () => {
  test('blocks a vote on your own photo and a wipe down on gold or star', () => {
    expect(canCastVote({ voterId: 'me', ownerId: 'me', stage: 'new', value: 'like' })).toMatch(
      /עצמך/,
    );
    expect(canCastVote({ voterId: 'me', ownerId: 'them', stage: 'gold', value: 'down' })).toMatch(
      /wipe up/,
    );
    expect(
      canCastVote({ voterId: 'me', ownerId: 'them', stage: 'star', value: 'down' }),
    ).not.toBeNull();
    expect(
      canCastVote({ voterId: 'me', ownerId: 'them', stage: 'gold', value: 'like' }),
    ).toBeNull();
    expect(
      canCastVote({ voterId: 'me', ownerId: 'them', stage: 'silver', value: 'down' }),
    ).toBeNull();
  });

  test('keeps one counter per person and moves it when the vote changes', () => {
    expect(applyCounters(10, 4, null, 'like')).toEqual({ likes: 11, downs: 4 });
    expect(applyCounters(10, 4, 'like', 'down')).toEqual({ likes: 9, downs: 5 });
    expect(applyCounters(10, 4, 'down', 'like')).toEqual({ likes: 11, downs: 3 });
    expect(applyCounters(10, 4, 'like', 'like')).toEqual({ likes: 10, downs: 4 });
    expect(applyCounters(0, 0, 'like', null)).toEqual({ likes: 0, downs: 0 });
  });
});
