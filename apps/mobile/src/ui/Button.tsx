import { Pressable, Text } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { ui } from './theme';

export function Button({
  title,
  onPress,
  primary,
  disabled,
  style,
  label,
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** 스크린리더 이름 (보이는 글자와 다를 때). */
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        ui.btn,
        primary && ui.btnPrimary,
        { opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <Text style={[ui.btnText, primary && ui.btnTextPrimary]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  title,
  on,
  onPress,
  label,
}: {
  title: string;
  on: boolean;
  onPress: () => void;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[ui.chip, on && ui.chipOn]}
    >
      <Text style={[ui.btnText, on && ui.btnTextPrimary]}>{title}</Text>
    </Pressable>
  );
}
