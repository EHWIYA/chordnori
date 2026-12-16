import { ScrollView, Text, View } from 'react-native';
import { reviewIsDue, useCatalog, useReviews } from '../learn';
import { useNav } from '../state';
import { Button } from '../ui/Button';
import { C, ui } from '../ui/theme';

const dueLabel = (iso: string) =>
  `${new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} 예정`;

export function Review() {
  const lessons = useCatalog().data ?? [];
  const { data } = useReviews();
  const { openQuiz, go } = useNav();
  const now = new Date();
  const active = (data ?? [])
    .filter((r) => !r.completed)
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  const due = active.filter((r) => reviewIsDue(r, now));
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.eyebrow}>SMART REVIEW</Text>
      <Text style={ui.h1} accessibilityRole="header">
        기억을 만드는 복습
      </Text>
      <View style={ui.card}>
        <Text style={[ui.h1, { fontSize: 34 }]}>{due.length}개</Text>
        <Text style={ui.muted}>
          지금 복습 · 진행 중 {active.length}개 · 1일 → 3일 → 7일 → 14일 → 30일
        </Text>
      </View>
      {active.length ? (
        active.map((r) => {
          const now_ = reviewIsDue(r, now);
          const title =
            lessons.find((v) => v.lesson.id === r.lessonId)?.lesson.title ?? r.title ?? r.lessonId;
          return (
            <View key={r.key} style={ui.card}>
              <Text style={{ fontWeight: '700', color: now_ ? C.correct : C.muted }}>
                {now_ ? '지금 복습 가능' : dueLabel(r.dueAt!)}
              </Text>
              <Text style={ui.h2}>{title}</Text>
              <Text style={ui.muted}>
                오답 {r.wrongCount}회 · 복습 단계 {r.stage} / 5
              </Text>
              <Button
                title="다시 풀기"
                label={`${title} 다시 풀기`}
                onPress={() => openQuiz(r.lessonId, true)}
              />
            </View>
          );
        })
      ) : (
        <View style={ui.card}>
          <Text style={ui.body}>
            아직 오답이 없습니다. 학습 후 퀴즈를 풀면 오답노트가 만들어집니다.
          </Text>
          <Button primary title="학습 시작" onPress={() => go('shorts')} />
        </View>
      )}
    </ScrollView>
  );
}
