import {
  useFonts,
  Vazirmatn_400Regular,
  Vazirmatn_500Medium,
  Vazirmatn_700Bold,
} from '@expo-google-fonts/vazirmatn';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Appearance, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DATABASE_NAME, initDatabase } from '@/db/database';
import { LaunchIntro } from '@/features/intro/LaunchIntro';
import { SyncManager } from '@/features/sync/SyncManager';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { useSettings } from '@/settings/store';
import { AppText, Button, EmptyState, Loading, useTheme, type Theme } from '@/ui';

void SplashScreen.preventAutoHideAsync();

function hideNativeSplash() {
  void SplashScreen.hideAsync();
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold });
  const themePreference = useSettings((s) => s.theme);
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } }),
  );

  useEffect(() => {
    Appearance.setColorScheme(themePreference === 'system' ? 'unspecified' : themePreference);
  }, [themePreference]);

  const [introDone, setIntroDone] = useState(!features.launchIntro);
  const finishIntro = useCallback(() => setIntroDone(true), []);

  useEffect(() => {
    // With the intro on, the native splash is hidden once the intro is on screen instead.
    if ((fontsLoaded || fontError) && !features.launchIntro) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Suspense fallback={<Loading />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} useSuspense>
          <QueryClientProvider client={queryClient}>
            <SyncManager />
            <Navigation />
          </QueryClientProvider>
        </SQLiteProvider>
      </Suspense>
      {introDone ? null : <LaunchIntro onShown={hideNativeSplash} onDone={finishIntro} />}
    </GestureHandlerRootView>
  );
}

function navigationTheme(theme: Theme) {
  const base = theme.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: theme.colors.primary,
      background: theme.colors.background,
      card: theme.colors.background,
      text: theme.colors.text,
      border: theme.colors.border,
    },
    fonts: {
      regular: { fontFamily: theme.fonts.regular, fontWeight: '400' as const },
      medium: { fontFamily: theme.fonts.medium, fontWeight: '500' as const },
      bold: { fontFamily: theme.fonts.bold, fontWeight: '700' as const },
      heavy: { fontFamily: theme.fonts.bold, fontWeight: '700' as const },
    },
  };
}

function Navigation() {
  const theme = useTheme();
  return (
    <ThemeProvider value={navigationTheme(theme)}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: theme.fonts.bold },
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="exam/new" options={{ presentation: 'modal', title: t.builder.title }} />
        <Stack.Screen
          name="image-viewer"
          options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }}
        />
      </Stack>
    </ThemeProvider>
  );
}

/** Shown by Expo Router when a screen throws while rendering. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.colors.background }}>
      <EmptyState icon="warning" title={t.errors.title} message={t.errors.message} />
      {__DEV__ ? (
        <AppText variant="caption" color="danger" selectable>
          {error.message}
        </AppText>
      ) : null}
      <Button label={t.common.retry} onPress={() => void retry()} />
    </View>
  );
}
