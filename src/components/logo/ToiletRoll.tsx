import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { rollSvg } from '@/components/logo/rollSvg';

type Props = {
  size?: number;
};

/** Placeholder lockup drawn from Dolev's pencil sketch. Swap assets/logo/roll.svg later. */
export function ToiletRoll({ size = 220 }: Props) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={t('err.logo_label')}
      style={{ width: size, height: size }}
    >
      <SvgXml xml={rollSvg} width={size} height={size} />
    </View>
  );
}
