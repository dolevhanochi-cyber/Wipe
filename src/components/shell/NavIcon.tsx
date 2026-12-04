import Svg, { Circle, Path } from 'react-native-svg';

import { colors } from '@/constants/theme';

type Name = 'home' | 'search' | 'board' | 'profile' | 'plus' | 'star';

export function NavIcon({ name, active = false }: { name: Name; active?: boolean }) {
  const color = active ? colors.gold : colors.text;
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      {name === 'home' ? (
        <Path
          d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5z"
          stroke={color}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      ) : null}
      {name === 'search' ? (
        <>
          <Circle cx={11} cy={11} r={6} stroke={color} strokeWidth={1.6} />
          <Path d="M16 16l4 4" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
        </>
      ) : null}
      {name === 'board' ? (
        <>
          <Path d="M5 19V9" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
          <Path d="M12 19V5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
          <Path d="M19 19v-7" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
        </>
      ) : null}
      {name === 'profile' ? (
        <>
          <Circle cx={12} cy={8} r={3.2} stroke={color} strokeWidth={1.6} />
          <Path
            d="M5 19c1.4-3 3.8-4.5 7-4.5S17.6 16 19 19"
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </>
      ) : null}
      {name === 'plus' ? (
        <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      ) : null}
      {name === 'star' ? (
        <Path
          d="m12 3.5 2.4 5.1 5.6.7-4.1 3.8 1.1 5.5L12 15.8 7 18.6l1.1-5.5L4 9.3l5.6-.7L12 3.5z"
          stroke={color}
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  );
}
