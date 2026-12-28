import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Fraunces_400Regular_Italic,
  Fraunces_600SemiBold,
  Fraunces_700Bold,
} from '@expo-google-fonts/fraunces';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
// Only for the Sign in with Google button, whose guidelines ask for Roboto Medium.
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { colors } from '../theme/tokens';
import { useSettings } from '../store/settings';
import { useStats } from '../store/stats';
import { useGame } from '../store/game';
import { useAccount } from '../store/account';
import { useShop } from '../store/shop';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Fraunces_400Regular_Italic,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Roboto_500Medium,
  });

  const hydrateSettings = useSettings((s) => s.hydrate);
  const hydrateStats = useStats((s) => s.hydrate);
  const checkSaved = useGame((s) => s.checkSaved);
  const hydrateAccount = useAccount((s) => s.hydrate);
  const hydrateShop = useShop((s) => s.hydrate);

  useEffect(() => {
    void hydrateSettings();
    void hydrateStats();
    void checkSaved();
    // Restores a saved session — and, in a browser just back from Google or
    // Facebook, finishes signing in.
    void hydrateAccount();
    void hydrateShop();
  }, [checkSaved, hydrateAccount, hydrateSettings, hydrateShop, hydrateStats]);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.night }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.night }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.night },
            animation: 'fade',
          }}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * If a screen ever throws while drawing, show this instead of a blank or
 * closed app: what happened in plain words, and a way back.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.night,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        gap: 16,
      }}
    >
      <Text style={{ color: colors.capiz, fontSize: 24, fontWeight: '700', textAlign: 'center' }}>
        Something went wrong
      </Text>
      <Text style={{ color: colors.capiz, opacity: 0.8, fontSize: 16, textAlign: 'center' }}>
        Your game is saved. Try again, or go back to the start.
      </Text>
      <Pressable accessibilityRole="button" onPress={retry} style={errorButton}>
        <Text style={{ color: colors.night, fontWeight: '700', letterSpacing: 1 }}>TRY AGAIN</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/')}>
        <Text style={{ color: colors.goldGlow, fontWeight: '600' }}>Back to the start</Text>
      </Pressable>
    </View>
  );
}

const errorButton = {
  backgroundColor: colors.gold,
  borderRadius: 16,
  paddingVertical: 14,
  paddingHorizontal: 28,
} as const;
