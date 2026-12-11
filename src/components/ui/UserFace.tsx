import { Image, View, type ImageStyle, type StyleProp, type TextStyle, Text } from 'react-native';

import { avatarFacesEnabled, faceSource } from '@/lib/avatar-face';

type Props = {
  /** profiles.avatar_face. Missing or out of range: the Classic face. */
  face?: number | null;
  /** Legacy uploaded avatar, used only while faces are off. */
  uri?: string | null;
  /** First letter shown while faces are off and there is no upload. */
  letter: string;
  style: StyleProp<ImageStyle>;
  letterStyle?: StyleProp<TextStyle>;
  /** Defaults to PRODUCT_CONFIG.avatarFacesEnabled. */
  facesOn?: boolean;
  testID?: string;
};

/**
 * One avatar everywhere a person is shown (decision 24): the roll face when faces are on,
 * otherwise the old upload or letter, unchanged. Decorative: the name next to it is the label.
 */
export function UserFace({ face, uri, letter, style, letterStyle, facesOn = avatarFacesEnabled(), testID }: Props) {
  if (facesOn) {
    return (
      <Image
        alt=""
        accessibilityLabel=""
        source={faceSource(face)}
        style={style}
        testID={testID ? `${testID}-face` : undefined}
      />
    );
  }
  if (uri) {
    return <Image alt="" accessibilityLabel="" source={{ uri }} style={style} testID={testID} />;
  }
  return (
    <View style={style as never} testID={testID}>
      <Text style={letterStyle}>{letter}</Text>
    </View>
  );
}
