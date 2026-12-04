import { useTranslation } from 'react-i18next';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';

export default function LeaderboardScreen() {
  const { t } = useTranslation();
  return <PlaceholderScreen title={t('screen.leaders')} body={t('screen.leaders_body')} />;
}
