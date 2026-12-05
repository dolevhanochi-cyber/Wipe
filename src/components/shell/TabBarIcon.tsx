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

import { colors } from '@/constants/theme';

/**
 * The only notification glyph. Swap this constant to change the tab icon.
 * Dolev chose the ringing roll (decision 26).
 */
export const TAB_NOTIFICATION_ICON = 'ringing-roll' as const;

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

function RingingRollIcon({ active }: { active: boolean }) {
  const waves = [
    'M4.05 9.2c-1.4 1.25-1.45 4.15 0 5.4',
    'M2.15 7.9c-2.2 2-2.25 6.15 0 8.15',
    'M19.95 9.2c1.4 1.25 1.45 4.15 0 5.4',
    'M21.85 7.9c2.2 2 2.25 6.15 0 8.15',
  ];
  if (!active) {
    return (
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6.15 7.25V16.35c0 1.55 2.6 2.7 5.85 2.7s5.85-1.15 5.85-2.7V7.25"
          stroke={OFF}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Ellipse cx={12} cy={7.25} rx={5.85} ry={2.45} stroke={OFF} strokeWidth={1.8} />
        <Ellipse cx={12} cy={7.25} rx={2.15} ry={0.85} stroke={OFF} strokeWidth={1.8} />
        {waves.map((d) => (
          <Path
            key={d}
            d={d}
            stroke={OFF}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    );
  }
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <GoldFill id="gnotificationson" />
        <Mask id="knotificationson">
          <Rect width={24} height={24} fill="#fff" />
          <Ellipse cx={12} cy={7.25} rx={2.2} ry={0.88} fill="#000" />
        </Mask>
      </Defs>
      <G mask="url(#knotificationson)">
        <Path
          d="M6.15 7.25V16.35c0 1.55 2.6 2.7 5.85 2.7s5.85-1.15 5.85-2.7V7.25c0 1.5-2.6 2.6-5.85 2.6S6.15 8.75 6.15 7.25z"
          fill="url(#gnotificationson)"
        />
        <Ellipse cx={12} cy={7.25} rx={5.85} ry={2.45} fill="url(#gnotificationson)" />
      </G>
      {waves.map((d) => (
        <Path
          key={d}
          d={d}
          fill="none"
          stroke="url(#gnotificationson)"
          strokeWidth={1.7}
          strokeLinecap="round"
        />
      ))}
    </Svg>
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
  const outline = active ? '#B97F00' : '#6A7686';
  const sheet = active ? '#CFC6B3' : '#8B97AD';
  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={left} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={active ? '#FFE27A' : '#9AA6BC'} />
          <Stop offset="1" stopColor={active ? '#E8A100' : '#6D7A92'} />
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
  'ringing-roll': RingingRollIcon,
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
  return <Notification active={active} />;
}
