import {
  useFonts,
  Vazirmatn_400Regular,
  Vazirmatn_500Medium,
  Vazirmatn_600SemiBold,
  Vazirmatn_700Bold,
  Vazirmatn_800ExtraBold,
} from '@expo-google-fonts/vazirmatn';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Appearance, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DATABASE_NAME, initDatabase } from '@/db/database';
import { HeaderAskButton } from '@/features/ask/components/AskButton';
import { refreshCatalog } from '@/features/content/load';
import { BackdropProvider } from '@/features/backdrop/components/BackdropProvider';
import { BookFlightHost, PAGE_FADE } from '@/features/library/components/BookOpening';
import { LaunchIntro } from '@/features/intro/LaunchIntro';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { useSettings } from '@/settings/store';
import { AppText, Button, EmptyState, iconFonts, LayoutProvider, Loading, useLayout, useTheme, type Theme } from '@/ui';

void SplashScreen.preventAutoHideAsync();

function hideNativeSplash() {
  void SplashScreen.hideAsync();
}

/** Runs before any screen: brings the database up to date and loads the courses on this phone. */
async function openDatabase(db: SQLiteDatabase): Promise<void> {
  await initDatabase(db);
  await refreshCatalog(db);
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Vazirmatn_400Regular,
    Vazirmatn_500Medium,
    Vazirmatn_600SemiBold,
    Vazirmatn_700Bold,
    Vazirmatn_800ExtraBold,
    ...iconFonts,
  });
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
      <LayoutProvider>
        <Suspense fallback={<Loading />}>
          <SQLiteProvider databaseName={DATABASE_NAME} onInit={openDatabase} useSuspense>
            <QueryClientProvider client={queryClient}>
              <Navigation />
            </QueryClientProvider>
          </SQLiteProvider>
        </Suspense>
        {introDone ? null : <LaunchIntro onShown={hideNativeSplash} onDone={finishIntro} />}
      </LayoutProvider>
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
      // Screens draw the forest themselves; this is what shows for an instant before they do.
      background: theme.colors.sceneShade,
      card: theme.colors.sceneShade,
      text: theme.colors.onScene,
      border: theme.colors.border,
    },
    fonts: {
      regular: { fontFamily: theme.fonts.regular, fontWeight: '400' as const },
      medium: { fontFamily: theme.fonts.medium, fontWeight: '500' as const },
      bold: { fontFamily: theme.fonts.bold, fontWeight: '700' as const },
      heavy: { fontFamily: theme.fonts.extrabold, fontWeight: '800' as const },
    },
  };
}

function Navigation() {
  const theme = useTheme();
  const layout = useLayout();
  return (
    <ThemeProvider value={navigationTheme(theme)}>
      {/* Every screen is topped by the forest canopy at dusk, in both themes. */}
      <StatusBar style="light" />
      <BackdropProvider>
        <Stack
          screenOptions={{
            // Never the route's file name: a screen without a title of its own shows none.
            title: '',
            headerTitleStyle: { fontFamily: theme.fonts.bold, fontSize: 17, color: theme.colors.onScene },
            headerTintColor: theme.colors.onScene,
            // The header floats over the forest; Screen lays a dusk under it so the title stays readable.
            headerTransparent: true,
            headerBackButtonDisplayMode: 'minimal',
            headerShadowVisible: false,
            // Questions about the notes are a tap away on every page: beside the back button (a tab has it beside its title).
            headerLeft: () => <HeaderAskButton />,
            headerBackVisible: true,
            contentStyle: { backgroundColor: theme.colors.sceneShade },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          {/* A sheet on a phone. On a tablet a sheet is a smaller window with a forest of its own inside the forest, so there it is a page. */}
          <Stack.Screen name="exam/new" options={{ presentation: layout.roomy ? 'card' : 'modal', title: t.builder.title }} />
          {/* A book is carried off its shelf to its page (BookOpening), which fades in over the scene it starts as, and out again. */}
          <Stack.Screen name="course/[courseId]/book/[bookId]" options={{ animation: 'fade', animationDuration: PAGE_FADE }} />
          <Stack.Screen name="settings" options={{ title: t.settings.title }} />
          <Stack.Screen name="sync" options={{ title: t.sync.title }} />
          <Stack.Screen name="courses" options={{ title: t.courses.title }} />
          <Stack.Screen name="exam-dates" options={{ title: t.examDates.title }} />
          <Stack.Screen name="search" options={{ title: t.search.title }} />
          {/* A sheet over the page it is about, which shows behind it. */}
          <Stack.Screen name="ask" options={{ title: t.ask.title, presentation: 'modal' }} />
          <Stack.Screen name="edit-question" options={{ title: t.editQuestion.title }} />
          <Stack.Screen
            name="image-viewer"
            options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }}
          />
        </Stack>
        {/* Above every screen: a book carried between its shelf and its page. */}
        <BookFlightHost />
      </BackdropProvider>
    </ThemeProvider>
  );
}

/** Shown by Expo Router when a screen throws while rendering. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.colors.background }}>
      <EmptyState icon="warning" tone="warning" title={t.errors.title} message={t.errors.message} />
      {__DEV__ ? (
        <AppText variant="caption" color="danger" selectable>
          {error.message}
        </AppText>
      ) : null}
      <Button label={t.common.retry} onPress={() => void retry()} />
    </View>
  );
}
