import type { PropsWithChildren } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { borderWidth, colors, fonts, radius, shadow, spacing } from '../theme';

export function Screen({ children, scrollEnabled = true }: PropsWithChildren<{ scrollEnabled?: boolean }>) {
  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" scrollEnabled={scrollEnabled}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children, muted }: PropsWithChildren<{ muted?: boolean }>) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function ErrorText({ children }: PropsWithChildren) {
  return children ? <Text style={styles.error}>{children}</Text> : null;
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={[styles.input, style]} {...props} />
    </View>
  );
}

export function Button({
  title,
  onPress,
  busy,
  disabled,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        pressed && styles.pressed,
        disabled && styles.dimmed,
      ]}>
      {busy ? (
        <ActivityIndicator color={primary ? colors.accentInk : colors.ink} />
      ) : (
        <Text style={[styles.buttonText, primary && { color: colors.accentInk }]}>{title}</Text>
      )}
    </Pressable>
  );
}

// A small rounded option, e.g. a prompt or who a post goes to.
export function Chip({ label, onPress, selected }: { label: string; onPress: () => void; selected?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.primary, pressed && styles.pressed]}>
      <Text style={[styles.chipText, selected && { color: colors.accentInk }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing, gap: spacing },
  title: { fontSize: 30, fontFamily: fonts.display, color: colors.ink },
  body: { fontSize: 16, fontFamily: fonts.regular, color: colors.ink, lineHeight: 22 },
  muted: { color: colors.muted },
  error: { fontSize: 15, fontFamily: fonts.bold, color: colors.danger },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth,
    borderRadius: radius,
    padding: spacing,
    gap: spacing / 2,
    ...shadow,
  },
  field: { gap: 6 },
  label: { fontSize: 14, fontFamily: fonts.heavy, color: colors.ink },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth,
    borderRadius: radius,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: fonts.regular,
    color: colors.ink,
  },
  button: {
    borderRadius: radius,
    borderWidth,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    ...shadow,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.card },
  // Pressing pushes the button down onto its shadow.
  pressed: { boxShadow: 'none', transform: [{ translateX: 3 }, { translateY: 3 }] },
  dimmed: { opacity: 0.5 },
  buttonText: { fontSize: 16, fontFamily: fonts.heavy, color: colors.ink },
  chip: {
    borderWidth,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.card,
    paddingVertical: 8,
    paddingHorizontal: 14,
    ...shadow,
  },
  chipText: { fontSize: 15, fontFamily: fonts.bold, color: colors.ink },
});
