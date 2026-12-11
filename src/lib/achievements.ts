import type { UploadThresholds } from '@/lib/thresholds';

const group = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** F24: the numbers for profile.achieve_sub, read from the live goals. */
export function achieveNumbers(goals: Pick<UploadThresholds, 's' | 'newHours' | 'gold' | 'star'>): {
  s: string;
  h: string;
  gold: string;
  star: string;
} {
  return { s: group(goals.s), h: group(goals.newHours), gold: group(goals.gold), star: group(goals.star) };
}

/** Keep the digits left-to-right inside the Hebrew line. */
export function achieveSub(line: string): string {
  return line.replace(/\d[\d,]*/g, (digits) => `\u2066${digits}\u2069`);
}
