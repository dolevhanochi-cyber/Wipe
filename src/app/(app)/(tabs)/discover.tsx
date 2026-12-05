import { useTranslation } from 'react-i18next';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';

export default function DiscoverScreen() {
  const { t } = useTranslation();
  return <PlaceholderScreen title={t('nav.discover')} body={t('home.coming_soon')} />;
}
