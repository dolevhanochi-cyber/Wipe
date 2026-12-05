import { useTranslation } from 'react-i18next';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';

export default function FavoritesScreen() {
  const { t } = useTranslation();
  return <PlaceholderScreen title={t('screen.favorites')} body={t('screen.favorites_body')} />;
}
