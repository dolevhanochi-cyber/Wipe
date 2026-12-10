import { Image } from 'expo-image';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Mask,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

import { TABBAR } from '@/constants/tabbar';
import { colors } from '@/constants/theme';

/**
 * The only notification glyph. Swap this constant to change the tab icon.
 * Dolev chose the ringing roll (decision 26).
 */
export const TAB_NOTIFICATION_ICON = 'talking-roll' as const;

const SIZE = 27;
const OFF = colors.muted;

function GoldFill({ id }: { id: string }) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor="#FFE9A0" />
      <Stop offset="0.45" stopColor="#FFC928" />
      <Stop offset="1" stopColor="#E09A00" />
    </LinearGradient>
  );
}

function HomeIcon({ active }: { active: boolean }) {
  if (!active) {
    return (
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"
          stroke={OFF}
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={12} cy={14.8} r={2.7} stroke={OFF} strokeWidth={1.8} />
        <Circle cx={12} cy={14.8} r={0.85} fill={OFF} />
      </Svg>
    );
  }
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <GoldFill id="ghomeon" />
        <Mask id="khomeon">
          <Rect width={24} height={24} fill="#fff" />
          <Circle cx={12} cy={14.8} r={3} fill="#000" />
        </Mask>
      </Defs>
      <G mask="url(#khomeon)">
        <Path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" fill="url(#ghomeon)" />
      </G>
      <Circle cx={12} cy={14.8} r={0.95} fill="url(#ghomeon)" />
    </Svg>
  );
}

function DiscoverIcon({ active }: { active: boolean }) {
  if (!active) {
    return (
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9.2} stroke={OFF} strokeWidth={1.7} strokeDasharray="2.1 2.35" />
        <Circle cx={12} cy={12} r={6.3} stroke={OFF} strokeWidth={1.5} />
        <Path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z" fill={OFF} stroke={OFF} strokeWidth={1.1} />
      </Svg>
    );
  }
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <GoldFill id="gdiscoveron" />
        <Mask id="kdiscoveron">
          <Rect width={24} height={24} fill="#fff" />
          <Path
            d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"
            fill="#000"
            stroke="#000"
            strokeWidth={1.1}
          />
        </Mask>
      </Defs>
      <Circle
        cx={12}
        cy={12}
        r={9.2}
        stroke="url(#gdiscoveron)"
        strokeWidth={1.7}
        strokeDasharray="2.1 2.35"
      />
      <G mask="url(#kdiscoveron)">
        <Circle cx={12} cy={12} r={6.8} fill="url(#gdiscoveron)" />
      </G>
    </Svg>
  );
}

function StarsIcon({ active }: { active: boolean }) {
  const star = 'M12 3.2l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.4-4.2 6-.9z';
  if (!active) {
    return (
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
        <Path
          d={star}
          stroke={OFF}
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={12} cy={12.4} r={1.9} stroke={OFF} strokeWidth={1.5} />
      </Svg>
    );
  }
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <GoldFill id="gstarson" />
        <Mask id="kstarson">
          <Rect width={24} height={24} fill="#fff" />
          <Circle cx={12} cy={12.4} r={2.2} fill="#000" />
        </Mask>
      </Defs>
      <G mask="url(#kstarson)">
        <Path d={star} fill="url(#gstarson)" stroke="url(#gstarson)" />
      </G>
    </Svg>
  );
}

const talkingRoll = {
  off: require('@/assets/brand/tabbar/notifications-off.webp'),
  on: require('@/assets/brand/tabbar/notifications-on.webp'),
};

function TalkingRollIcon({ active, size = SIZE }: { active: boolean; size?: number }) {
  return (
    <Image
      source={active ? talkingRoll.on : talkingRoll.off}
      style={{ width: size, height: size }}
      contentFit="contain"
      alt=""
      accessibilityLabel=""
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

function ProfileRoll({ active }: { active: boolean }) {
  const left = active ? 'lprofileon' : 'lprofileoff';
  const right = active ? 'rprofileon' : 'rprofileoff';
  const clipA = active ? 'aprofileon' : 'aprofileoff';
  const clipB = active ? 'bprofileon' : 'bprofileoff';
  const body = 'M3.3 7.4V17.4C3.3 19.2 6.5 20.6 10.5 20.6S17.7 19.2 17.7 17.4V7.4Z';
  const core = active ? '#6B4700' : '#5A667D';
  const ink = active ? '#2A1F0D' : '#2B3752';
  // Inactive edges lightened for theme B glass (#2E4062-ish): >= 3:1 (decision 66 note).
  const outline = active ? '#B97F00' : '#C9D3E3';
  const sheet = active ? '#CFC6B3' : '#C9D3E3';
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={left} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={active ? '#FFE27A' : '#9AA6BC'} />
          <Stop offset="1" stopColor={active ? '#E8A100' : '#8B97AD'} />
        </LinearGradient>
        <LinearGradient id={right} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={active ? '#FFFFFF' : '#DCE3EE'} />
          <Stop offset="1" stopColor={active ? '#CBD3E0' : '#AEB9CC'} />
        </LinearGradient>
        <ClipPath id={clipA}>
          <Rect x={0} y={0} width={10.5} height={24} />
        </ClipPath>
        <ClipPath id={clipB}>
          <Rect x={10.5} y={0} width={14} height={24} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipA})`}>
        <Path d={body} fill={`url(#${left})`} />
        <Ellipse cx={10.5} cy={7.4} rx={7.2} ry={3.1} fill={`url(#${left})`} />
      </G>
      <G clipPath={`url(#${clipB})`}>
        <Path d={body} fill={`url(#${right})`} />
        <Ellipse cx={10.5} cy={7.4} rx={7.2} ry={3.1} fill={`url(#${right})`} />
      </G>
      <Ellipse cx={10.5} cy={7.5} rx={2.7} ry={1.05} fill={core} opacity={0.85} />
      <Path
        d="M17.7 10.8 21.3 11.9V18.8L17.7 18.2z"
        fill={`url(#${right})`}
        stroke={sheet}
        strokeWidth={0.5}
      />
      <Path
        d="M3.3 7.4V17.4C3.3 19.2 6.5 20.6 10.5 20.6S17.7 19.2 17.7 17.4V7.4"
        stroke={outline}
        strokeWidth={0.7}
        opacity={0.6}
      />
      <Circle cx={7.3} cy={13} r={1.35} fill={ink} />
      <Circle cx={7.75} cy={12.55} r={0.42} fill="#fff" />
      <Path d="M12.2 13.1q1.1-1.1 2.3 0" stroke={ink} strokeWidth={0.95} />
      <Path d="M7.4 16q2.8 2.4 6 0" stroke={ink} strokeWidth={0.95} />
    </Svg>
  );
}

const NOTIFICATION_ICONS = {
  'talking-roll': TalkingRollIcon,
} as const;

export function TabBarIcon({
  name,
  active,
}: {
  name: 'home' | 'discover' | 'stars' | 'notifications' | 'profile';
  active: boolean;
}) {
  if (name === 'home') return <HomeIcon active={active} />;
  if (name === 'discover') return <DiscoverIcon active={active} />;
  if (name === 'stars') return <StarsIcon active={active} />;
  if (name === 'profile') return <ProfileRoll active={active} />;
  const Notification = NOTIFICATION_ICONS[TAB_NOTIFICATION_ICON];
  return <Notification active={active} size={TABBAR.bell} />;
}
