/**
 * "Privacy policy", opening public/privacy.html on the website. Apple and
 * Google both ask for the policy to be easy to reach inside the app as well as
 * on the store page (App Store guideline 5.1.1(i)).
 */

import React from 'react';
import { Linking, Platform, Pressable, Text } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { PRIVACY_URL } from '../lib/config';
import { fontSize, type } from '../theme/tokens';
import { usePalette } from './ui';

export function PrivacyLink({
  label = 'Privacy policy',
  align = 'center',
}: {
  label?: string;
  align?: 'left' | 'center';
}) {
  const palette = usePalette();
  const open = () => {
    // On a phone, a sheet over the app; in a browser, a new tab.
    if (Platform.OS === 'web') void Linking.openURL(PRIVACY_URL);
    else void WebBrowser.openBrowserAsync(PRIVACY_URL);
  };
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={open} hitSlop={8}>
      <Text
        style={{
          fontFamily: type.label,
          fontSize: fontSize.small,
          color: palette.goldGlow,
          textAlign: align,
          textDecorationLine: 'underline',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
