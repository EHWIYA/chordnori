import type { Answer, QuestionDto } from '@chordnori/api-client';
import { ROOT_NAMES, mod12 } from '@chordnori/music-engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../api.js';
import { useFindLesson, useLessonPayload, useQuestions } from '../content/lessons.js';
import { useSubmitAnswer } from '../learn/queries.js';
import { useUi } from '../state.js';
import { Piano } from './Piano.js';

const QUIZ_START = 60;
const names = (notes: readonly number[]) =>
  [...new Set(notes.map(mod12))]
    .sort((a, b) => a - b)
    .map((pc) => ROOT_NAMES[pc])
    .join(' · ');

/**
 * 퀴즈 창: 강의의 문제를 차례로 푼다. 문제마다 시도 ID를 하나씩 만들어 같은 시도가 두 번 기록되지 않게 한다.
 * 채점은 항상 서버가 한다 (정답은 클라이언트에 없다).
 */
export function QuizDialog() {
  const quiz = useUi((s) => s.quiz);
  const close = useUi((s) => s.closeQuiz);
  const member = useAuth((s) => Boolean(s.session));
  const ref = useRef<HTMLDialogElement>(null);
  const view = useFindLesson()(quiz?.lessonId);
  const target = view?.lesson;
  const payload = useLessonPayload(target?.id ?? '', target?.version ?? 0);
  const questions = useQuestions(target?.id, target?.version);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState<boolean[]>([]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (quiz && !d.open) {
      setIndex(0);
      setScore([]);
      d.showModal();
    }
    if (!quiz && d.open) d.close();
  }, [quiz]); // 창을 열고 닫을 때만 실행한다

  const list = questions.data ?? [];
  const question = list[index];
  const finished = list.length > 0 && score.length === list.length && index >= list.length - 1;
  if (!target || !question || !payload.data) {
    return (
      <dialog ref={ref} className="quiz" aria-label="퀴즈" onClose={close}>
        <div className="card" aria-busy={!questions.isError}>
          {questions.isError || payload.isError
            ? '문제를 불러오지 못했습니다.'
            : '문제를 불러오는 중…'}
          <button type="button" className="btn full" style={{ marginTop: 12 }} onClick={close}>
            닫기
          </button>
        </div>
      </dialog>
    );
  }

  return (
    <dialog ref={ref} className="quiz" aria-labelledby="quiz-title" onClose={close}>
      <div className="card">
        <div className="row between">
          <span className="eyebrow">
            {quiz?.reviewing ? 'REVIEW' : 'QUICK QUIZ'} · {index + 1} / {list.length}
          </span>
          <button type="button" className="iconbtn" aria-label="퀴즈 닫기" onClick={close}>
            ✕
          </button>
        </div>
        <QuestionView
          key={`${quiz?.lessonId}:${question.id}`}
          question={question}
          lesson={{ id: target.id, version: target.version, versionId: target.versionId }}
          conceptId={payload.data.conceptId}
          total={list.length}
          reviewing={Boolean(quiz?.reviewing)}
          onGraded={(correct) => setScore((s) => (s.length > index ? s : [...s, correct]))}
        />
        {score.length > index &&
          (finished ? (
            <>
              <p className="quizscore" role="status">
                {list.length}문제 중 <b>{score.filter(Boolean).length}개</b> 정답
              </p>
              <button
                type="button"
                className="btn primary full"
                style={{ marginTop: 12 }}
                onClick={close}
                autoFocus
              >
                {score.every(Boolean) ? '학습 완료' : '틀린 문제는 오답노트에 저장됨'} · 닫기
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn primary full"
              style={{ marginTop: 12 }}
              onClick={() => setIndex((i) => i + 1)}
              autoFocus
            >
              다음 문제 →
            </button>
          ))}
        <p className="muted fineprint">
          {member
            ? '채점과 기록은 서버에 저장됩니다.'
            : '채점은 서버가 하고, 게스트 기록은 이 브라우저에만 저장됩니다.'}
        </p>
      </div>
    </dialog>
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
  const notify = useUi((s) => s.notify);
  const attemptId = useMemo(() => crypto.randomUUID(), []);
  const submit = useSubmitAnswer();
  const [choice, setChoice] = useState<number | null>(null);
  const [keys, setKeys] = useState<number[]>([]);
  const result = submit.data;
  const locked = Boolean(result) || submit.isPending;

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
  const pick = (i: number) => {
    setChoice(i);
    send(question.type === 'ox' ? { type: 'ox', value: i === 0 } : { type: 'choice', index: i });
  };
  const press = (midi: number) => {
    if (locked) return;
    if (question.type === 'bass') setKeys([midi]);
    else
      setKeys((k) =>
        k.includes(midi) ? k.filter((x) => x !== midi) : [...k, midi].sort((a, b) => a - b),
      );
  };
  const keyboard = question.type === 'pitch-set' || question.type === 'bass';

  return (
    <>
      <h2 id="quiz-title" style={{ margin: '12px 0' }}>
        {question.prompt}
      </h2>
      {keyboard ? (
        <>
          <Piano
            notes={keys}
            bass={question.type === 'bass' ? keys[0] : undefined}
            start={QUIZ_START}
            onKey={press}
            label={question.type === 'bass' ? '최저음 고르기 건반' : '구성음 고르기 건반'}
          />
          <p className="muted" aria-live="polite">
            {keys.length ? `고른 음: ${names(keys)}` : '건반을 눌러 고르세요.'}
          </p>
          {!result && (
            <button
              type="button"
              className="btn primary full"
              disabled={keys.length === 0 || submit.isPending}
              onClick={() =>
                send(
                  question.type === 'bass'
                    ? { type: 'bass', note: keys[0]! }
                    : { type: 'pitch-set', notes: keys },
                )
              }
            >
              제출
            </button>
          )}
        </>
      ) : (
        <div className="steps">
          {question.options.map((o, i) => {
            const cls = result ? (i === choice ? (result.correct ? 'correct' : 'wrong') : '') : '';
            return (
              <button
                key={o}
                type="button"
                className={`option ${cls}`}
                disabled={locked}
                onClick={() => pick(i)}
              >
                {o}
                <span aria-hidden="true">
                  {result && i === choice ? (result.correct ? '✓' : '✕') : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {result && (
        <div className="feedback" role="status">
          <b>{result.correct ? '정답입니다!' : '오답이에요. 다시 확인해 보세요.'}</b>
          <p>{result.explanation}</p>
        </div>
      )}
    </>
  );
}
