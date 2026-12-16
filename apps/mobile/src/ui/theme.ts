import { colors } from '@chordnori/design-tokens';
import { StyleSheet } from 'react-native';
import { MIN_TOUCH } from '../logic/keyboard';

export const C = colors;

export const ui = StyleSheet.create({
  screen: { padding: 18, paddingBottom: 40, gap: 16 },
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: C.purpleText },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink },
  h2: { fontSize: 19, fontWeight: '800', color: C.ink },
  body: { fontSize: 15, color: C.ink, lineHeight: 22 },
  muted: { fontSize: 14, color: C.muted, lineHeight: 20 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 19,
    borderWidth: 1,
    borderColor: C.line,
    padding: 18,
    gap: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  btn: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 18,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#cfcde0',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: C.purple, borderColor: C.purple },
  btnText: { fontSize: 15, fontWeight: '700', color: C.ink },
  btnTextPrimary: { color: '#fff' },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderColor: '#cfcde0',
    borderRadius: 11,
    paddingHorizontal: 12,
    fontSize: 16,
    color: C.ink,
    backgroundColor: '#fff',
  },
  label: { fontSize: 14, fontWeight: '700', color: C.ink },
  chip: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: C.purple, borderColor: C.purple },
});
