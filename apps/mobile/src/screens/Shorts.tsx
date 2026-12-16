import { playbackEvents } from '@chordnori/audio-engine';
import { playbackOf, practiceOf, sceneLabel, visualOf } from '@chordnori/content-engine';
import { STEP_TIMES } from '@chordnori/content-schema';
import type { PublicLessonV2 } from '@chordnori/content-schema';
import { useCallback } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { playNow } from '../audio/rn-output';
import { useCatalog, useCompleted, useLessonPayload, useMarkStarted } from '../learn';
import type { LessonView } from '../learn';
import { END_MS, formatClock, usePlayer } from '../player';
import { useNav } from '../state';
import { Button, Chip } from '../ui/Button';
import { StageCircle } from '../ui/Circle';
import { Piano } from '../ui/Piano';
import { C, ui } from '../ui/theme';

export function Shorts() {
  const lessons = useCatalog().data ?? [];
  const id = useNav((s) => s.lessonId);
  const view = lessons.find((v) => v.lesson.id === id) ?? lessons[0];
  const payload = useLessonPayload(view?.lesson.id, view?.lesson.version);
  if (!view) return <Text style={[ui.muted, { padding: 18 }]}>아직 배포된 강의가 없습니다.</Text>;
  if (payload.isError) {
    return (
      <View style={ui.screen}>
        <Text style={ui.body}>강의를 불러오지 못했습니다.</Text>
        <Button title="다시 시도" onPress={() => void payload.refetch()} />
      </View>
    );
  }
  if (!payload.data)
    return <ActivityIndicator style={{ marginTop: 40 }} accessibilityLabel="강의를 불러오는 중" />;
  return (
    <Player key={`${view.lesson.id}@${view.lesson.version}`} view={view} l={payload.data.lesson} />
  );
}

function Player({ view, l }: { view: LessonView; l: PublicLessonV2 }) {
  const completed = useCompleted();
  const started = useMarkStarted();
  const { openQuiz, notify, setPractice, go } = useNav();
  const t = view.lesson;
  const onPlay = useCallback(
    () => started.mutate({ id: t.id, version: t.version, versionId: t.versionId }),
    [started, t],
  );
  const { timeMs, playing, scene, play, pause, seek } = usePlayer(l, onPlay);
  const practice = practiceOf(l.topic);
  const hear = () =>
    playNow(playbackEvents(playbackOf(l.topic), scene.notes)).catch(() =>
      notify('오디오를 재생하지 못했습니다.'),
    );

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.eyebrow}>{view.chapterName} · 45초</Text>
      <Text style={ui.h1} accessibilityRole="header">
        {l.title}
      </Text>
      <View
        style={[ui.card, { backgroundColor: C.navy, borderColor: C.navy, alignItems: 'center' }]}
      >
        <View style={[ui.row, { justifyContent: 'space-between', alignSelf: 'stretch' }]}>
          <Text style={[ui.eyebrow, { color: C.lavender }]}>
            0{scene.index + 1} / {scene.kind}
          </Text>
          <Text
            style={{ color: '#fff' }}
            accessibilityLabel={`재생 시간 ${Math.floor(timeMs / 1000)}초`}
          >
            {formatClock(timeMs)} / 0:45
          </Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800' }}>
          {sceneLabel(l.topic, scene.notes)}
        </Text>
        {visualOf(l.topic) === 'circle' ? (
          <StageCircle notes={scene.notes} dir={l.topic.kind === 'circle' ? l.topic.dir : 1} />
        ) : (
          <Piano notes={scene.notes} height={110} label="장면 건반" />
        )}
        <Text
          style={{ color: '#fff', fontSize: 16, lineHeight: 24, textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {scene.caption}
        </Text>
        <View style={ui.row}>
          <Button
            primary
            title={playing ? 'Ⅱ 일시정지' : timeMs >= END_MS ? '↺ 다시 재생' : '▶ 재생'}
            onPress={() => (playing ? pause() : void play())}
          />
          <Button title="♫ 소리" label="소리 듣기" onPress={() => void hear()} />
          <Button title="↺" label="처음으로" onPress={() => seek(0)} />
        </View>
      </View>
      <View style={ui.row} accessibilityLabel="구간 목록">
        {l.steps.map((s, i) => (
          <Chip
            key={s.kind}
            on={scene.index === i}
            title={`${STEP_TIMES[i]}초 ${s.kind}`}
            onPress={() => seek(STEP_TIMES[i]! * 1000)}
          />
        ))}
      </View>
      <View style={ui.row}>
        <Button
          title={practice.mode === 'circle' ? '5도권 실습' : '건반 실습'}
          onPress={() => {
            pause();
            setPractice(
              practice.mode === 'circle'
                ? { mode: 'circle', key: practice.root, dir: practice.dir }
                : {
                    mode: 'chord',
                    root: practice.root,
                    type: practice.quality,
                    inv: practice.inversion,
                  },
            );
            go('practice');
          }}
        />
        <Button
          primary
          title="퀴즈 도전 →"
          onPress={() => {
            pause();
            openQuiz(l.id);
          }}
        />
        {completed.has(l.id) && (
          <Text style={{ color: C.correct, fontWeight: '700' }}>✓ 학습 완료</Text>
        )}
      </View>
    </ScrollView>
  );
}
