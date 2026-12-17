import { View } from 'react-native';

import { smooth, useTheme } from '@/ui/theme';

import { Glyph, Icon, type GlyphName, type IconName } from './Icon';
import { TONES, type Tone } from './tones';

export interface IconTileProps {
  /** An interface icon… */
  icon?: IconName;
  /** …or a pictorial glyph. */
  glyph?: GlyphName;
  tone?: Tone;
  size?: number;
  /** Filled with the strong color and a light icon, instead of the soft tint. */
  solid?: boolean;
}

/** An icon on a soft rounded tile: the leading mark of rows, stats and empty states. */
export function IconTile({ icon, glyph, tone = 'primary', size = 40, solid = false }: IconTileProps) {
  const theme = useTheme();
  const t = TONES[tone];
  const background = solid ? theme.colors[t.fg] : theme.colors[t.bg];
  const tint = solid ? theme.colors[tone === 'neutral' ? 'surface' : t.bg] : theme.colors[t.fg];
  const iconSize = Math.round(size * 0.52);
  return (
    <View
      style={[
        smooth,
        { width: size, height: size, borderRadius: size * 0.32, backgroundColor: background, alignItems: 'center', justifyContent: 'center' },
      ]}>
      {glyph ? <Glyph name={glyph} size={iconSize + 1} tint={tint} /> : icon ? <Icon name={icon} size={iconSize} tint={tint} /> : null}
    </View>
  );
}
