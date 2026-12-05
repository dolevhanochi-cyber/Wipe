import { colors } from '@/constants/colors';

export { colors };

export const font = {
  regular: 'Heebo_400Regular',
  medium: 'Heebo_500Medium',
  bold: 'Heebo_700Bold',
  heading: 'SecularOne_400Regular',
  english: 'PlusJakartaSans_400Regular',
  englishStrong: 'PlusJakartaSans_600SemiBold',
  englishBold: 'PlusJakartaSans_700Bold',
} as const;

export const rtlText = {
  textAlign: 'auto' as const,
};

export const size = {
  tabNotifBadgeRight: 5,
  tabNotifBadgeTop: -3,
} as const;

export const ltrRow = {
  direction: 'ltr' as const,
  flexDirection: 'row' as const,
};
