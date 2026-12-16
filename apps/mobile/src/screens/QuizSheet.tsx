import type { Answer, QuestionDto } from '@chordnori/api-client';
import { ROOT_NAMES, mod12 } from '@chordnori/music-engine';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useAuth } from '../api';
import { useCatalog, useLessonPayload, useQuestions, useSubmitAnswer } from '../learn';
import { uuidV4 } from '../logic/uuid';
import { useNav } from '../state';
import { Button } from '../ui/Button';
import { Piano } from '../ui/Piano';
import { C, ui } from '../ui/theme';

const QUIZ_START = 60;
const names = (notes: readonly number[]) =>
  [...new Set(notes.map(mod12))]
    .sort((a, b) => a - b)
    .map((pc) => ROOT_NAMES[pc])
    .join(' · ');

/**
 * 퀴즈 창 (웹과 같은 규칙): 강의의 문제를 차례로 풀고, 문제마다 시도 ID를 하나씩 만든다. 채점은 서버.
 */
export function QuizSheet() {
  const { quiz, closeQuiz } = useNav();
  const member = useAuth((s) => Boolean(s.session));
  const lessons = useCatalog().data ?? [];
  const target = lessons.find((v) => v.lesson.id === quiz?.lessonId)?.lesson;
  const payload = useLessonPayload(target?.id, target?.version);
  const questions = useQuestions(target?.id, target?.version);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState<boolean[]>([]);

  useEffect(() => {
    setIndex(0);
    setScore([]);
  }, [quiz]); // 창을 열 때마다 처음 문제부터

  const list = questions.data ?? [];
  const question = list[index];
  const answered = score.length > index;
  const finished = list.length > 0 && score.length === list.length;

  return (
    <Modal visible={Boolean(quiz)} animationType="slide" transparent onRequestClose={closeQuiz}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(25,27,45,0.45)' }}>
        <ScrollView
          style={{ maxHeight: '88%' }}
          contentContainerStyle={[
            ui.card,
            { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 32 },
          ]}
        >
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.eyebrow}>
              {quiz?.reviewing ? 'REVIEW' : 'QUICK QUIZ'} · {Math.min(index + 1, list.length || 1)}{' '}
              / {list.length || 1}
            </Text>
            <Button title="✕" label="퀴즈 닫기" onPress={closeQuiz} />
          </View>
          {!question || !target || !payload.data ? (
            questions.isError || payload.isError ? (
              <Text style={ui.body}>문제를 불러오지 못했습니다.</Text>
            ) : (
              <ActivityIndicator accessibilityLabel="문제를 불러오는 중" />
            )
          ) : (
            <>
              <QuestionView
                key={`${quiz?.lessonId}:${question.id}`}
                question={question}
                lesson={{ id: target.id, version: target.version, versionId: target.versionId }}
                conceptId={payload.data.conceptId}
                total={list.length}
                reviewing={Boolean(quiz?.reviewing)}
                onGraded={(correct) => setScore((s) => (s.length > index ? s : [...s, correct]))}
              />
              {answered &&
                (finished ? (
                  <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
                    <Text style={ui.h2}>
                      {list.length}문제 중 {score.filter(Boolean).length}개 정답
                    </Text>
                    <Button
                      primary
                      title={`${score.every(Boolean) ? '학습 완료' : '틀린 문제는 오답노트에 저장됨'} · 닫기`}
                      onPress={closeQuiz}
                    />
                  </View>
                ) : (
                  <Button primary title="다음 문제 →" onPress={() => setIndex((i) => i + 1)} />
                ))}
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

function QuestionView({
  question,
  lesson,
  conceptId,
  total,
  reviewing,
  onGraded,
}: {
  question: QuestionDto;
  lesson: { id: string; version: number; versionId: string };
  conceptId: string;
  total: number;
  reviewing: boolean;
  onGraded: (correct: boolean) => void;
}) {
  const { notify } = useNav();
  const attemptId = useMemo(() => uuidV4(), []);
  const submit = useSubmitAnswer();
  const [choice, setChoice] = useState<number | null>(null);
  const [keys, setKeys] = useState<number[]>([]);
  const result = submit.data;
  const locked = Boolean(result) || submit.isPending;
  const keyboard = question.type === 'pitch-set' || question.type === 'bass';

  const send = (answer: Answer) => {
    if (locked) return;
    submit.mutate(
      {
        clientAttemptId: attemptId,
        lesson,
        conceptId,
        questionId: question.id,
        answer,
        totalQuestions: total,
        reviewing,
      },
      {
        onSuccess: (r) => onGraded(r.correct),
        onError: () => {
          setChoice(null);
          notify('채점하지 못했습니다. 연결을 확인하고 다시 골라 주세요.');
        },
      },
    );
  };
  const press = (midi: number) => {
    if (locked) return;
    if (question.type === 'bass') setKeys([midi]);
    else
      setKeys((k) =>
        k.includes(midi) ? k.filter((x) => x !== midi) : [...k, midi].sort((a, b) => a - b),
      );
  };

  return (
    <>
      <Text style={ui.h2} accessibilityRole="header">
        {question.prompt}
      </Text>
      {keyboard ? (
        <>
          <Piano
            notes={keys}
            bass={question.type === 'bass' ? keys[0] : undefined}
            start={QUIZ_START}
            onKey={press}
            label={question.type === 'bass' ? '최저음 고르기 건반' : '구성음 고르기 건반'}
          />
          <Text style={ui.muted} accessibilityLiveRegion="polite">
            {keys.length ? `고른 음: ${names(keys)}` : '건반을 눌러 고르세요.'}
          </Text>
          {!result && (
            <Button
              primary
              title="제출"
              disabled={keys.length === 0 || submit.isPending}
              onPress={() =>
                send(
                  question.type === 'bass'
                    ? { type: 'bass', note: keys[0]! }
                    : { type: 'pitch-set', notes: keys },
                )
              }
            />
          )}
        </>
      ) : (
        question.options.map((o, i) => {
          const picked = result && i === choice;
          const border = picked ? (result.correct ? C.correct : C.wrong) : C.line;
          return (
            <Pressable
              key={o}
              accessibilityRole="button"
              accessibilityState={{ disabled: locked, selected: i === choice }}
              disabled={locked}
              onPress={() => {
                setChoice(i);
                send(
                  question.type === 'ox'
                    ? { type: 'ox', value: i === 0 }
                    : { type: 'choice', index: i },
                );
              }}
              style={[
                ui.btn,
                { alignItems: 'flex-start', borderColor: border, borderWidth: picked ? 2 : 1 },
              ]}
            >
              <Text style={ui.btnText}>
                {o}
                {picked ? (result.correct ? '  ✓' : '  ✕') : ''}
              </Text>
            </Pressable>
          );
        })
      )}
      {result && (
        <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
          <Text style={[ui.h2, { color: result.correct ? C.correct : C.wrong }]}>
            {result.correct ? '정답입니다!' : '오답이에요. 다시 확인해 보세요.'}
          </Text>
          <Text style={ui.body}>{result.explanation}</Text>
        </View>
      )}
    </>
  );
}
