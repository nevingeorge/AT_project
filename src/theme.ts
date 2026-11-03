// Retro default theme: warm cream background, thick ink outlines with hard
// offset shadows, sunny yellow buttons, rounded corners and fun fonts.
// Screens should take everything from here (or from components/ui) so the
// look can change in one place.
import { Nunito_400Regular, Nunito_700Bold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { Shrikhand_400Regular } from '@expo-google-fonts/shrikhand';

export const colors = {
  background: '#FFF1DC',
  card: '#FFFBF4',
  ink: '#2B2118',
  muted: '#7A6A5A',
  border: '#2B2118',
  // Fill for buttons, selected chips and your own chat bubbles.
  accent: '#FFC94A',
  accentInk: '#2B2118',
  // Text links and highlights on the background.
  link: '#C8442A',
  danger: '#C0392B',
};

// Loaded by the root layout with useFonts; the keys are the fontFamily names.
export const fontFiles = { Shrikhand_400Regular, Nunito_400Regular, Nunito_700Bold, Nunito_800ExtraBold };

export const fonts = {
  display: 'Shrikhand_400Regular',
  regular: 'Nunito_400Regular',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
};

export const radius = 16;
export const spacing = 16;
export const borderWidth = 2;

// The hard, unblurred drop shadow from the retro references.
export const shadow = { boxShadow: `3px 3px 0px ${colors.border}` } as const;

// Headers for every Expo Router stack.
export const stackScreenOptions = {
  headerStyle: { backgroundColor: colors.background },
  headerTintColor: colors.ink,
  headerTitleStyle: { fontFamily: fonts.display, fontSize: 22 },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
};
