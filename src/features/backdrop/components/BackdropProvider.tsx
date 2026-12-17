import type { ReactNode } from 'react';

import { SceneProvider } from '@/ui';

import { useBackdrop } from '../hooks';

/** Hands every screen the forest chosen in Settings: today's, or the one that was fixed. */
export function BackdropProvider({ children }: { children: ReactNode }) {
  const { photo } = useBackdrop();
  return <SceneProvider photo={photo}>{children}</SceneProvider>;
}
