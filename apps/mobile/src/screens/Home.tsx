import { Pressable, ScrollView, Text, View } from 'react-native';
import { useCatalog, useCompleted, useSummary } from '../learn';
import type { LessonView } from '../learn';
import { useNav } from '../state';
import { Button } from '../ui/Button';
import { C, ui } from '../ui/theme';

export function LessonRow({ v, done }: { v: LessonView; done: boolean }) {
  const go = useNav((s) => s.go);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${v.lesson.title}, ${v.chapterName}${done ? ', 학습 완료' : ''}`}
      onPress={() => go('shorts', v.lesson.id)}
      style={({ pressed }) => [
        ui.card,
        { flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 14,
          backgroundColor: v.lesson.visual === 'circle' ? C.navy : '#efeafd',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            fontWeight: '800',
            fontSize: 13,
            color: v.lesson.visual === 'circle' ? '#fff' : C.ink,
            textAlign: 'center',
          }}
        >
          {v.mark}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[ui.muted, { fontSize: 12 }]}>
          {done ? '✓ 학습 완료' : `${v.chapterName} · 45초`}
        </Text>
        <Text style={[ui.body, { fontWeight: '800' }]}>{v.lesson.title}</Text>
        <Text style={ui.muted}>{v.desc}</Text>
      </View>
    </Pressable>
  );
}

export function Home() {
  const lessons = useCatalog().data ?? [];
  const { data: s } = useSummary();
  const completed = useCompleted();
  const go = useNav((st) => st.go);
  const current = lessons.find((v) => v.lesson.id === s?.lastLessonId) ?? lessons[0];
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.eyebrow}>YOUR MUSIC JOURNEY</Text>
      <Text style={ui.h1} accessibilityRole="header">
        음악을 이해하는 시간
      </Text>
      {current && (
        <View style={[ui.card, { backgroundColor: C.navy, borderColor: C.navy }]}>
          <Text style={[ui.eyebrow, { color: C.lavender }]}>
            {s?.lastLessonId ? 'CONTINUE LEARNING' : 'START LEARNING'}
          </Text>
          <Text style={[ui.h2, { color: '#fff' }]}>{current.lesson.title}</Text>
          <Text style={[ui.muted, { color: '#cbc7dd' }]}>{current.desc}</Text>
          <Button
            primary
            title={`▶ ${s?.lastLessonId ? '학습 이어가기' : '학습 시작하기'}`}
            onPress={() => go('shorts', current.lesson.id)}
          />
        </View>
      )}
      <View style={[ui.card, ui.row, { justifyContent: 'space-between' }]}>
        <Stat label="완료한 학습" value={`${s?.completed ?? 0} / ${lessons.length}`} />
        <Stat label="오답 복습" value={`${s?.activeReviews ?? 0}개`} />
        <Stat label="정답률" value={`${s?.accuracy ?? 0}%`} />
      </View>
      <Text style={ui.h2} accessibilityRole="header">
        전체 강의
      </Text>
      {lessons.map((v) => (
        <LessonRow key={v.lesson.id} v={v} done={completed.has(v.lesson.id)} />
      ))}
    </ScrollView>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label} ${value}`}>
      <Text style={[ui.muted, { fontSize: 12 }]}>{label}</Text>
      <Text style={[ui.h2, { fontSize: 22 }]}>{value}</Text>
    </View>
  );
}
