import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useAuth } from '../api';
import { useCatalog, useLessonPayload, useQuestions, useSubmitAnswer } from '../learn';
import { uuidV4 } from '../logic/uuid';
import { useNav } from '../state';
import { Button } from '../ui/Button';
import { C, ui } from '../ui/theme';

/** 퀴즈 창. 열 때마다 시도 ID를 하나 만들어 같은 시도가 두 번 기록되지 않게 한다. 채점은 서버. */
export function QuizSheet() {
  const { quiz, closeQuiz, notify } = useNav();
  const member = useAuth((s) => Boolean(s.session));
  const lessons = useCatalog().data ?? [];
  const target = lessons.find((v) => v.lesson.id === quiz?.lessonId)?.lesson;
  const payload = useLessonPayload(target?.id, target?.version);
  const questions = useQuestions(target?.id, target?.version);
  const attemptId = useMemo(() => (quiz ? uuidV4() : ''), [quiz]);
  const [choice, setChoice] = useState<number | null>(null);
  const submit = useSubmitAnswer();

  useEffect(() => {
    setChoice(null);
    submit.reset();
  }, [quiz]); // 창을 열 때마다 초기화

  const question = questions.data?.[0];
  const result = submit.data;
  const answer = (i: number) => {
    if (!target || !question || !payload.data || submit.isPending || result) return;
    setChoice(i);
    submit.mutate(
      {
        clientAttemptId: attemptId,
        lesson: { id: target.id, version: target.version, versionId: target.versionId },
        conceptId: payload.data.conceptId,
        questionId: question.id,
        choice: i,
        reviewing: Boolean(quiz?.reviewing),
      },
      {
        onError: () => {
          setChoice(null);
          notify('채점하지 못했습니다. 연결을 확인하고 다시 골라 주세요.');
        },
      },
    );
  };

  return (
    <Modal visible={Boolean(quiz)} animationType="slide" transparent onRequestClose={closeQuiz}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(25,27,45,0.45)' }}>
        <ScrollView
          style={{ maxHeight: '85%' }}
          contentContainerStyle={[
            ui.card,
            { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 32 },
          ]}
        >
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.eyebrow}>{quiz?.reviewing ? 'REVIEW' : 'QUICK QUIZ'} · 1 / 1</Text>
            <Button title="✕" label="퀴즈 닫기" onPress={closeQuiz} />
          </View>
          {!question ? (
            questions.isError ? (
              <Text style={ui.body}>문제를 불러오지 못했습니다.</Text>
            ) : (
              <ActivityIndicator accessibilityLabel="문제를 불러오는 중" />
            )
          ) : (
            <>
              <Text style={ui.h2} accessibilityRole="header">
                {question.prompt}
              </Text>
              {question.options.map((o, i) => {
                const picked = result && i === choice;
                const border = picked ? (result.correct ? C.correct : C.wrong) : C.line;
                return (
                  <Pressable
                    key={o}
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: Boolean(result) || submit.isPending,
                      selected: i === choice,
                    }}
                    disabled={Boolean(result) || submit.isPending}
                    onPress={() => answer(i)}
                    style={[
                      ui.btn,
                      {
                        alignItems: 'flex-start',
                        borderColor: border,
                        borderWidth: picked ? 2 : 1,
                      },
                    ]}
                  >
                    <Text style={ui.btnText}>
                      {o}
                      {picked ? (result.correct ? '  ✓' : '  ✕') : ''}
                    </Text>
                  </Pressable>
                );
              })}
              {result && (
                <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
                  <Text style={[ui.h2, { color: result.correct ? C.correct : C.wrong }]}>
                    {result.correct ? '정답입니다!' : '오답이에요. 다시 확인해 보세요.'}
                  </Text>
                  <Text style={ui.body}>{result.explanation}</Text>
                  <Button
                    primary
                    title={`${result.correct ? '학습 완료' : '오답노트에 저장됨'} · 닫기`}
                    onPress={closeQuiz}
                  />
                </View>
              )}
              <Text style={ui.muted}>
                {member
                  ? '채점과 기록은 서버에 저장됩니다.'
                  : '채점은 서버가 하고, 게스트 기록은 이 기기에만 저장됩니다.'}
              </Text>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
