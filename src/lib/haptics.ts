import * as Haptics from 'expo-haptics';

import { getSettings } from '@/settings/store';

/** Haptic feedback that respects the user's setting and never throws. */
function run(effect: () => Promise<void>) {
  if (!getSettings().haptics) return;
  effect().catch(() => {});
}

export const haptics = {
  tap: () => run(() => Haptics.selectionAsync()),
  impact: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
