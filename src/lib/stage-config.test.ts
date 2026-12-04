import { STAGE_RULES, PHOTO_MAX_BYTES, PHOTO_MAX_EDGE } from './photo-rules';
import { STAGE_CONFIG } from './stage-config';

describe('stage clock', () => {
  test('photo rules read the single config instead of their own numbers', () => {
    expect(STAGE_RULES.newLikeGoal).toBe(STAGE_CONFIG.newLikeGoal);
    expect(STAGE_RULES.silverLikeGoal).toBe(STAGE_CONFIG.silverLikeGoal);
    expect(STAGE_RULES.starLikeGoal).toBe(STAGE_CONFIG.starLikeGoal);
    expect(STAGE_RULES.newWindowHours).toBe(STAGE_CONFIG.newWindowHours);
    expect(STAGE_RULES.silverWindowHours).toBe(STAGE_CONFIG.silverWindowHours);
    expect(STAGE_RULES.graceHours).toBe(STAGE_CONFIG.graceHours);
    expect(STAGE_RULES.graceMinDowns).toBe(STAGE_CONFIG.graceMinDowns);
    expect(PHOTO_MAX_EDGE).toBe(STAGE_CONFIG.photoMaxEdge);
    expect(PHOTO_MAX_BYTES).toBe(STAGE_CONFIG.photoMaxBytes);
  });
});
