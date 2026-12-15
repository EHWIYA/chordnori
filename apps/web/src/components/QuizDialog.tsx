import { useEffect, useMemo, useRef, useState } from 'react';
import { findLesson } from '../content/lessons.js';
import { useSubmitAnswer } from '../guest/queries.js';
import { useUi } from '../state.js';

/** 퀴즈 창. 열 때마다 시도 ID를 하나 만들어 같은 시도가 두 번 기록되지 않게 한다. */
export function QuizDialog() {
  const quiz = useUi((s) => s.quiz);
  const close = useUi((s) => s.closeQuiz);
  const notify = useUi((s) => s.notify);
  const ref = useRef<HTMLDialogElement>(null);
  const view = findLesson(quiz?.lessonId);
  const attemptId = useMemo(() => (quiz ? crypto.randomUUID() : ''), [quiz]);
  const [choice, setChoice] = useState<number | null>(null);
  const submit = useSubmitAnswer();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (quiz && !d.open) {
      setChoice(null);
      submit.reset();
      d.showModal();
    }
    if (!quiz && d.open) d.close();
  }, [quiz]); // 창을 열고 닫을 때만 실행한다

  if (!view) return <dialog ref={ref} className="quiz" onClose={close} />;
  const q = view.lesson.quiz;
  const result = submit.data;

  const answer = (i: number) => {
    if (submit.isPending || result) return;
    setChoice(i);
    submit.mutate(
      { clientAttemptId: attemptId, lesson: view.lesson, choice: i },
      { onError: () => notify('기록을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.') },
    );
  };

  return (
    <dialog ref={ref} className="quiz" aria-labelledby="quiz-title" onClose={close}>
      <div className="card">
        <div className="row between">
          <span className="eyebrow">{quiz?.reviewing ? 'REVIEW' : 'QUICK QUIZ'} · 1 / 1</span>
          <button type="button" className="iconbtn" aria-label="퀴즈 닫기" onClick={close}>
            ✕
          </button>
        </div>
        <h2 id="quiz-title" style={{ margin: '12px 0' }}>
          {q.prompt}
        </h2>
        <div className="steps">
          {q.options.map((o, i) => {
            const cls = result ? (i === choice ? (result.correct ? 'correct' : 'wrong') : '') : '';
            return (
              <button
                key={o}
                type="button"
                className={`option ${cls}`}
                disabled={Boolean(result) || submit.isPending}
                onClick={() => answer(i)}
              >
                {o}
                <span aria-hidden="true">
                  {result && i === choice ? (result.correct ? '✓' : '✕') : ''}
                </span>
              </button>
            );
          })}
        </div>
        {result && (
          <>
            <div className="feedback" role="status">
              <b>{result.correct ? '정답입니다!' : '오답이에요. 다시 확인해 보세요.'}</b>
              <p>{result.explanation}</p>
            </div>
            <button
              type="button"
              className="btn primary full"
              style={{ marginTop: 12 }}
              onClick={close}
              autoFocus
            >
              {result.correct ? '학습 완료' : '오답노트에 저장됨'} · 닫기
            </button>
          </>
        )}
        <p className="muted fineprint">
          게스트 학습은 이 기기에서 채점하며, 기록은 이 브라우저에만 저장됩니다.
        </p>
      </div>
    </dialog>
  );
}
