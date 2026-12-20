/**
 * The forest behind every screen.
 *
 * `Backdrop` is the photograph itself, in daylight for the light theme and at
 * dusk for the dark one. Which forest it is comes from `SceneProvider` at the
 * root of the app (see features/backdrop). A `Screen` lays it under its content
 * and marks everything inside as being "on the scene". Text and icons that sit
 * straight on the photograph ask for the `adaptive` colors, which turn light and
 * gain a soft shadow there; anything on a card (`Surface`, `Sheet`) is off the
 * scene again and keeps its paper colors.
 */
import { Image } from 'expo-image';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha } from '@/ui/color';
import { useLayout } from '@/ui/layout';
import { smooth, useTheme, type ColorName } from '@/ui/theme';

/** A photograph in its two lights: by day for the light theme, at dusk for the dark one. */
export interface ScenePhoto {
  /** Framed for a tall, narrow window (a phone), with the shade at its top and bottom edges already in the picture. */
  light: number;
  dark: number;
  /** The same forest framed for a wider window: a tablet, upright or on its side. */
  tablet?: {
    light: number;
    dark: number;
    /** Which part shows when the window is wider than the picture: 0 its top, 1 its bottom. */
    focus?: number;
    /** How much stronger than usual the shade at the top is (a bright sky behind the titles). */
    shade?: number;
  };
}

/** A window narrower than this (width over height) takes the tall picture. A phone is about 0.46, a tablet upright 0.75. */
const TALL_BELOW = 0.6;

const PhotoContext = createContext<ScenePhoto | null>(null);

/** Sets the photograph behind every screen inside it. */
export function SceneProvider({ photo, children }: { photo: ScenePhoto; children: ReactNode }) {
  return <PhotoContext.Provider value={photo}>{children}</PhotoContext.Provider>;
}

const SceneContext = createContext(false);

/** Whether this component sits straight on the photograph (not on a card). */
export function useOnScene(): boolean {
  return useContext(SceneContext);
}

export function OnScene({ children }: { children: ReactNode }) {
  return <SceneContext.Provider value>{children}</SceneContext.Provider>;
}

export function OffScene({ children }: { children: ReactNode }) {
  return <SceneContext.Provider value={false}>{children}</SceneContext.Provider>;
}

export function Backdrop() {
  const theme = useTheme();
  const layout = useLayout();
  const photo = useContext(PhotoContext);
  const tablet = photo?.tablet && layout.width / layout.height >= TALL_BELOW ? photo.tablet : null;
  const pair = tablet ?? photo;
  const source = pair ? (theme.dark ? pair.dark : pair.light) : null;
  // The picture a screen opens with is simply there; one that takes its place later fades in.
  const [opening] = useState(source);
  if (source === null) return null;
  const { sceneShade } = theme.colors;
  // The tablet picture is shown whole upright and as a band on its side, so its edges are shaded here, to the window.
  const top = Math.min(0.92, (theme.dark ? 0.6 : 0.5) * (tablet?.shade ?? 1));
  const bottom = theme.dark ? 0.45 : 0.38;
  return (
    <>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition={tablet ? { left: '50%', top: `${Math.round((tablet.focus ?? 0.5) * 100)}%` } : undefined}
        priority="high"
        transition={source === opening ? 0 : 500}
        pointerEvents="none"
        accessible={false}
      />
      {tablet ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.shadeTop,
              {
                height: Math.min(340, layout.height * 0.36),
                backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, top)} 0%, ${alpha(sceneShade, top * 0.62)} 30%, ${alpha(sceneShade, top * 0.2)} 68%, ${alpha(sceneShade, 0)} 100%)`,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.shadeBottom,
              {
                height: Math.min(300, layout.height * 0.3),
                backgroundImage: `linear-gradient(to top, ${alpha(sceneShade, bottom)} 0%, ${alpha(sceneShade, bottom * 0.45)} 40%, ${alpha(sceneShade, 0)} 100%)`,
              },
            ]}
          />
        </>
      ) : null}
    </>
  );
}

/** Paper colors and the color each becomes on the photograph. */
const ON_SCENE: Partial<Record<ColorName, ColorName>> = {
  text: 'onScene',
  textMuted: 'onSceneMuted',
  textFaint: 'onSceneMuted',
  primary: 'onSceneAccent',
  success: 'onSceneAccent',
  accent: 'accentBright',
};

export function sceneColor(color: ColorName): ColorName {
  return ON_SCENE[color] ?? color;
}

/** Lifts light text off the leaves behind it. */
export const sceneShadow: TextStyle = {
  textShadowColor: 'rgba(1, 22, 10, 0.72)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 7,
};

/** The height of a stack screen's (transparent) header, status bar included. */
export function useHeaderInset(): number {
  return useSafeAreaInsets().top + (Platform.OS === 'ios' ? 44 : 56);
}

/**
 * The same for a screen shown as a sheet over another (`presentation: 'modal'`): its header is the
 * sheet's own, with no status bar above it and taller than a page's, so the stack's measure of it is used.
 */
export function useSheetHeaderInset(): number {
  const measured = useContext(HeaderHeightContext);
  const page = useHeaderInset();
  return measured || page;
}

/**
 * How far beyond the screen's padding a sheet of paper reaches on each side. A screen
 * sets it (see `sheetBleed`) so that the paper never leaves a mere sliver of forest beside it.
 */
export const SheetBleed = createContext(0);

/** Less forest than this beside the paper is a sliver: the paper then takes the whole width. */
const NARROWEST_MARGIN = 48;

/** The bleed for a sheet in a column of the given greatest width, in a window of the given width and padding. */
export function sheetBleed(windowWidth: number, column: number, padding: number): number {
  const beside = (windowWidth - column) / 2 - padding;
  return beside > 0 && beside < NARROWEST_MARGIN ? beside : 0;
}

/**
 * A sheet of paper over the forest, for long reading: as wide as the screen's
 * column and its padding (the whole screen on a phone), rounded at the top, and
 * reaching to the end of the screen however far it is scrolled.
 */
export function Sheet({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const { padding, gap } = useLayout();
  const side = padding + useContext(SheetBleed);
  const paper = theme.colors.background;
  return (
    <OffScene>
      <View
        style={[
          styles.sheet,
          smooth,
          {
            backgroundColor: paper,
            borderTopLeftRadius: theme.radius.xxl,
            borderTopRightRadius: theme.radius.xxl,
            marginHorizontal: -side,
            paddingHorizontal: side,
            paddingTop: padding + 6,
            gap,
          },
          style,
        ]}>
        {children}
        {/* Keeps paper under the text when the page is pulled past its end. */}
        <View pointerEvents="none" style={[styles.tail, { backgroundColor: paper }]} />
      </View>
    </OffScene>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 1, paddingBottom: 8, boxShadow: '0 -10px 30px rgba(1, 22, 10, 0.28)' },
  shadeTop: { position: 'absolute', top: 0, left: 0, right: 0 },
  shadeBottom: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  // Placed with `bottom`, not `top: '100%'`: a percentage is measured without the sheet's padding and would overlap its last lines.
  tail: { position: 'absolute', left: 0, right: 0, bottom: -1400, height: 1400 },
});
