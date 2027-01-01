import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { AppText, DotMatrix, EveThemeProvider, Pill, colors, space } from '@eve/ui';
import { ConfirmProvider } from '@/components/ConfirmProvider';
import { AppProvider, useApp } from '@/state/AppProvider';
import { PluginProvider } from '@/plugins/PluginProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Full-screen biometric lock shown at launch when enabled in settings. */
function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const unlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Odblokuj EVE',
        cancelLabel: 'Anuluj',
        disableDeviceFallback: false,
      });
      if (result.success) onUnlock();
      else setMessage('Nie udało się zweryfikować. Spróbuj ponownie.');
    } catch {
      setMessage('Biometria jest chwilowo niedostępna. Użyj PIN-u urządzenia.');
    } finally {
      setBusy(false);
    }
  }, [busy, onUnlock]);

  useEffect(() => {
    void unlock();
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[styles.lock, { paddingTop: insets.top + 80, paddingBottom: insets.bottom + 32 }]}>
      <DotMatrix columns={5} rows={5} dotSize={6} gap={10} accentColumn={4} />
      <AppText variant="display" center style={{ marginTop: space.xxl }}>
        Zablokowano
      </AppText>
      <AppText variant="callout" color={colors.textMuted} center style={{ marginTop: space.sm }}>
        {message ?? 'EVE jest chroniona biometrią. Odblokuj, aby wrócić do rozmów.'}
      </AppText>
      <Pill label={busy ? 'Weryfikuję…' : 'Odblokuj'} size="lg" selected onPress={unlock} style={{ marginTop: space.xxl, alignSelf: 'center' }} />
    </View>
  );
}

function ThemedRoot() {
  const { ready, settings, notice } = useApp();
  const insets = useSafeAreaInsets();
  const [locked, setLocked] = useState<boolean | null>(null);
  const biometricWanted = settings.biometric;

  // Decide once per launch whether to lock (needs async capability check).
  useEffect(() => {
    if (!ready || locked !== null) return;
    let cancelled = false;
    (async () => {
      if (!biometricWanted) {
        if (!cancelled) setLocked(false);
        return;
      }
      try {
        const [hasHardware, enrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!cancelled) setLocked(hasHardware && enrolled);
      } catch {
        if (!cancelled) setLocked(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, locked, biometricWanted]);

  if (locked === null) {
    return <View style={styles.lock} />;
  }
  if (locked) {
    return <LockScreen onUnlock={() => setLocked(false)} />;
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'fade',
          animationDuration: 180,
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="chat/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="memory" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="storage" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="map" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="plugins" options={{ animation: 'slide_from_right' }} />
      </Stack>
      {notice ? (
        <View pointerEvents="none" style={[styles.noticeWrap, { bottom: insets.bottom + 86 }]}>
          <View style={styles.notice}>
            <AppText variant="callout" center color={colors.text} numberOfLines={3}>
              {notice}
            </AppText>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Root() {
  const { ready, settings } = useApp();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  });

  const fontsReady = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (fontsReady && ready) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady, ready]);

  if (!fontsReady || !ready) {
    return (
      <View style={styles.lock}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <EveThemeProvider fontScale={settings.fontScale}>
      <ThemedRoot />
    </EveThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <PluginProvider>
          <ConfirmProvider>
            <Root />
          </ConfirmProvider>
        </PluginProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  lock: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  noticeWrap: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  notice: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.strokeStrong,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxWidth: 420,
  },
});
