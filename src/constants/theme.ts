import { colors } from '@/constants/colors';

export { colors };

export const font = {
  regular: 'Heebo_400Regular',
  medium: 'Heebo_500Medium',
  bold: 'Heebo_700Bold',
  heading: 'SecularOne_400Regular',
} as const;

export const rtlText = {
  writingDirection: 'rtl' as const,
  textAlign: 'right' as const,
};

export const ltrRow = {
  direction: 'ltr' as const,
  flexDirection: 'row' as const,
};
