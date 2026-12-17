import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MAX_CONTENT_WIDTH, useTheme } from '@/ui/theme';

import { AppText } from './AppText';

export interface ScreenProps {
  children: ReactNode;
  /** Large title at the top of the content (tab screens, which have no navigation header). */
  title?: string;
  /** A tab root screen: no header above it, so it handles the status-bar inset itself. */
  tab?: boolean;
  /** Content pinned to the bottom, outside the scroll area (e.g. action buttons). */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pad the bottom with the safe-area inset (screens without a tab bar). */
  bottomInset?: boolean;
}

/** Standard screen container: themed background, padding, centered max width on tablets. */
export function Screen({ children, title, tab = false, footer, contentStyle, bottomInset = false }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const padding = theme.spacing.lg;
  // iOS adjusts scroll insets for the status bar and tab bar automatically; Android draws edge-to-edge.
  const topInset = tab && Platform.OS !== 'ios' ? insets.top : 0;
  const bottom = bottomInset && !footer ? insets.bottom : 0;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { padding, paddingTop: padding + topInset, paddingBottom: padding * 2 + bottom },
          contentStyle,
        ]}>
        {title ? (
          <AppText variant="display" weight="bold" accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              paddingHorizontal: padding,
              paddingTop: theme.spacing.md,
              paddingBottom: (bottomInset ? insets.bottom : 0) + theme.spacing.md,
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.background,
            },
          ]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: 16 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  footerInner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
});
