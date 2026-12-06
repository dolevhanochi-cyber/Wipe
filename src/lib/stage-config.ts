/**
 * The only client copy of the stage clock.
 * The server mirror is public.stage_rules() in
 * supabase/migrations/20261204170600_stage_config.sql.
 * Change a threshold here and in that one row together.
 */
export const STAGE_CONFIG = {
  newLikeGoal: 100,
  silverLikeGoal: 300,
  starLikeGoal: 1000,
  newWindowHours: 24,
  silverWindowHours: 24,
  graceHours: 2,
  graceMinDowns: 20,
  photoMaxEdge: 1600,
  photoMaxBytes: 5 * 1024 * 1024,
  captionMax: 200,
} as const;
