import { arpeggioEvents, chordEvents } from '@chordnori/audio-engine';
import {
  CHORD_FORMULAS,
  CHORD_QUALITIES,
  ROOT_NAMES,
  chord,
  circleNext,
  mod12,
  spellChord,
} from '@chordnori/music-engine';
import { ScrollView, Text, View } from 'react-native';
import { playNow } from '../audio/rn-output';
import { useNav } from '../state';
import { Button, Chip } from '../ui/Button';
import { CircleOfFifths } from '../ui/Circle';
import { Piano } from '../ui/Piano';
import { ui } from '../ui/theme';

export function Practice() {
  const { practice: p, setPractice: set, notify } = useNav();
  const sound = (events: Parameters<typeof playNow>[0]) =>
    playNow(events).catch(() => notify('오디오를 재생하지 못했습니다.'));
  const size = CHORD_FORMULAS[p.type].length;
  const inv = Math.min(p.inv, size - 1);
  const v = chord(p.root, p.type, inv);
  const spelled = spellChord(ROOT_NAMES[p.root]!, p.type);
  const voiced = [...spelled.slice(inv), ...spelled.slice(0, inv)];
  const circleNotes = [0, 1, 2].map((j) => 60 + mod12(p.key + j * p.dir * 7));

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.eyebrow}>PRACTICE</Text>
      <Text style={ui.h1} accessibilityRole="header">
        직접 눌러 보는 실습
      </Text>
      <View style={ui.row} accessibilityRole="tablist">
        <Chip title="코드 탐색" on={p.mode === 'chord'} onPress={() => set({ mode: 'chord' })} />
        <Chip title="5도권" on={p.mode === 'circle'} onPress={() => set({ mode: 'circle' })} />
      </View>
      {p.mode === 'chord' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.label}>근음</Text>
            <View style={ui.row}>
              {ROOT_NAMES.map((n, i) => (
                <Chip key={n} title={n} on={p.root === i} onPress={() => set({ root: i })} />
              ))}
            </View>
            <Text style={ui.label}>코드 유형</Text>
            <View style={ui.row}>
              {CHORD_QUALITIES.map((q) => (
                <Chip
                  key={q}
                  title={q}
                  on={p.type === q}
                  onPress={() => set({ type: q, inv: 0 })}
                />
              ))}
            </View>
            <Text style={ui.label}>전위</Text>
            <View style={ui.row}>
              {Array.from({ length: size }, (_, i) => (
                <Chip
                  key={i}
                  title={i === 0 ? '기본형' : `${i}전위`}
                  on={inv === i}
                  onPress={() => set({ inv: i })}
                />
              ))}
            </View>
          </View>
          <View style={ui.card}>
            <Text style={ui.h2} accessibilityLiveRegion="polite">
              {`${ROOT_NAMES[p.root]} ${p.type}${inv ? ` / ${voiced[0]}` : ''}`}
            </Text>
            <Text style={ui.muted}>
              구성음 {voiced.join(' · ')} · 최저음 {voiced[0]}
            </Text>
            <Piano
              notes={v.midi}
              bass={v.midi[0]}
              onKey={(m) => void sound(chordEvents([m]))}
              label="코드 건반"
            />
            <View style={ui.row}>
              <Button primary title="코드로 듣기" onPress={() => void sound(chordEvents(v.midi))} />
              <Button title="한 음씩 듣기" onPress={() => void sound(arpeggioEvents(v.midi))} />
            </View>
          </View>
        </>
      ) : (
        <View style={ui.card}>
          <View style={ui.row}>
            <Chip title="상행 +7" on={p.dir === 1} onPress={() => set({ dir: 1 })} />
            <Chip title="하행 −7" on={p.dir === -1} onPress={() => set({ dir: -1 })} />
          </View>
          <CircleOfFifths selected={p.key} dir={p.dir} onSelect={(pc) => set({ key: pc })} />
          <Text style={ui.muted}>
            {ROOT_NAMES[p.key]}에서 {p.dir === 1 ? '위' : '아래'}로 완전5도 →{' '}
            {ROOT_NAMES[circleNext(p.key, p.dir)]}
          </Text>
          <Button
            primary
            title="세 근음 듣기"
            onPress={() => void sound(arpeggioEvents(circleNotes))}
          />
        </View>
      )}
    </ScrollView>
  );
}
