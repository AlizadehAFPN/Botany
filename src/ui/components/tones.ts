import type { ColorName } from '@/ui/theme';

/** A named pair of soft background and strong foreground, shared by pills, icon tiles and stat tiles. */
export type Tone = 'neutral' | 'primary' | 'accent' | 'clay' | 'success' | 'warning' | 'danger' | 'info' | 'lecture';

export const TONES: Record<Tone, { bg: ColorName; fg: ColorName }> = {
  neutral: { bg: 'surfaceMuted', fg: 'textMuted' },
  primary: { bg: 'primarySoft', fg: 'primary' },
  accent: { bg: 'accentSoft', fg: 'accent' },
  clay: { bg: 'claySoft', fg: 'clay' },
  success: { bg: 'successSoft', fg: 'success' },
  warning: { bg: 'warningSoft', fg: 'warning' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
  info: { bg: 'infoSoft', fg: 'info' },
  lecture: { bg: 'lectureSoft', fg: 'lecture' },
};
