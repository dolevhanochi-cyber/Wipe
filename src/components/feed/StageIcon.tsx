import Svg, { Circle, Defs, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';

import type { PhotoStage } from '@/lib/photo-rules';

/**
 * Decision 12: the stage badge is a drawn Wipe icon, not an emoji or text alone.
 * These are assets/brand/svg/badge-{new,silver,gold,star}.svg drawn with react-native-svg
 * (the bundle has no SVG file loader). stage-icon.test.ts checks every shape and colour
 * against those files, so the two cannot drift apart.
 */
export function StageIcon({ stage, size = 18, testID }: { stage: PhotoStage; size?: number; testID?: string }) {
  if (stage === 'new') {
    return (
      <Svg width={size * 2} height={size} viewBox="0 0 72 36" testID={testID}>
        <Rect x="2" y="4" width="68" height="28" rx="14" fill="#F7F2E8" stroke="#F7F2E8" strokeWidth="3" />
        <Rect x="4.5" y="6.5" width="63" height="23" rx="11.5" fill="#F7F2E8" stroke="#1E1A12" strokeWidth="1.4" />
      </Svg>
    );
  }
  if (stage === 'silver') {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" testID={testID}>
        <Defs>
          <LinearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#EEF2F7" />
            <Stop offset=".5" stopColor="#AEB9C7" />
            <Stop offset="1" stopColor="#6A7686" />
          </LinearGradient>
        </Defs>
        <Circle cx="24" cy="24" r="20" fill="url(#sg)" stroke="#F7F2E8" strokeWidth="2.2" />
        <Circle cx="24" cy="24" r="16" fill="none" stroke="#fff" strokeWidth="1" opacity=".5" />
      </Svg>
    );
  }
  if (stage === 'gold') {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" testID={testID}>
        <Defs>
          <LinearGradient id="gg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFE9B0" />
            <Stop offset=".5" stopColor="#E08A1E" />
            <Stop offset="1" stopColor="#8C4A0B" />
          </LinearGradient>
        </Defs>
        <Polygon
          points="24,4 42,14 42,34 24,44 6,34 6,14"
          fill="url(#gg)"
          stroke="#FFE9B0"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" testID={testID}>
      <Defs>
        <LinearGradient id="hg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#7C5CFF" />
          <Stop offset=".5" stopColor="#FF5FA8" />
          <Stop offset="1" stopColor="#27C4E8" />
        </LinearGradient>
      </Defs>
      <Circle cx="24" cy="24" r="20" fill="url(#hg)" stroke="#F7F2E8" strokeWidth="2.2" />
      <Polygon
        points="24,8 27.2,18.2 38,18.5 29.4,24.8 32.8,35 24,29.2 15.2,35 18.6,24.8 10,18.5 20.8,18.2"
        fill="#F7F2E8"
      />
    </Svg>
  );
}
