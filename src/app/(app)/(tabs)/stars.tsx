import { useTranslation } from 'react-i18next';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';

export default function StarsScreen() {
  const { t } = useTranslation();
  return <PlaceholderScreen title={t('stars.title')} body={t('stars.empty')} />;
}
