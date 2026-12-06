import { useTranslation } from 'react-i18next';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';

export default function SearchScreen() {
  const { t } = useTranslation();
  return <PlaceholderScreen title={t('discover.search_ph')} body={t('screen.search_body')} />;
}
