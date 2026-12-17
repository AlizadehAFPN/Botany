import { Text, type TextProps, type TextStyle } from 'react-native';

import { containerDirection, detectDirection, textDirection } from '@/ui/bidi';
import { useTheme, type ColorName, type FontWeight, type TypeVariant } from '@/ui/theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  weight?: FontWeight;
  color?: ColorName;
  align?: TextStyle['textAlign'];
  /** Multiplies the font size and line height (reading text size setting). */
  scale?: number;
  /**
   * Detect the direction from the text itself. Use for content strings (titles that
   * may be English); leave off for UI labels, which follow the app direction.
   */
  bidi?: boolean;
}

/** The only text component the app uses: applies the Vazirmatn font, type scale and theme color. */
export function AppText({
  variant = 'body',
  weight = 'regular',
  color = 'text',
  align,
  scale = 1,
  bidi = false,
  style,
  children,
  ...rest
}: AppTextProps) {
  const theme = useTheme();
  const size = theme.type[variant];
  const dirStyle = bidi && typeof children === 'string' ? bidiStyle(children) : undefined;
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        {
          fontFamily: theme.fonts[weight],
          fontSize: size.fontSize * scale,
          lineHeight: size.lineHeight * scale,
          color: theme.colors[color],
        },
        dirStyle,
        align ? { textAlign: align } : null,
        style,
      ]}>
      {children}
    </Text>
  );
}

function bidiStyle(text: string): TextStyle {
  const dir = detectDirection(text);
  return { ...(containerDirection(dir) as TextStyle), ...textDirection(dir) };
}
