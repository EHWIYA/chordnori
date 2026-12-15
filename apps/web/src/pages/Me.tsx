import { Heading } from '../components/LessonCard.js';
import { LESSONS, findLesson } from '../content/lessons.js';
import { useAttempts, useResetGuest, useSummary } from '../guest/queries.js';
import { useUi } from '../state.js';

export function Me() {
  const { data: s } = useSummary();
  const { data: attempts } = useAttempts(10);
  const reset = useResetGuest();
  const notify = useUi((st) => st.notify);

  const onReset = () => {
    if (!window.confirm('이 브라우저에 저장된 학습 기록을 모두 지울까요? 되돌릴 수 없습니다.'))
      return;
    reset.mutate(undefined, { onSuccess: () => notify('학습 기록을 초기화했습니다.') });
  };

  return (
    <>
      <Heading
        eyebrow="MY LEARNING"
        title="나의 학습 기록"
        sub="이 브라우저에 저장된 학습 활동을 확인하세요."
      />
      <div className="grid">
        <div className="card">
          <h2>게스트 학습자</h2>
          <p className="muted">
            현재 기기에서 학습 기록을 저장합니다. 계정 연동은 다음 단계에서 지원합니다.
          </p>
          <div className="stats">
            <div>
              <small>완료한 학습</small>
              <b>
                {s?.completed ?? 0} / {LESSONS.length}
              </b>
            </div>
            <div>
              <small>정답률</small>
              <b>{s?.accuracy ?? 0}%</b>
            </div>
          </div>
        </div>
        <div className="card">
          <h2>학습 기록 관리</h2>
          <p className="muted">기록은 서버로 보내지 않고 이 브라우저(IndexedDB)에만 남습니다.</p>
          <button
            type="button"
            className="btn outlined"
            style={{ marginTop: 15 }}
            onClick={onReset}
            disabled={reset.isPending}
          >
            학습 기록 초기화
          </button>
        </div>
      </div>
      <section className="section card">
        <h2>최근 퀴즈 기록</h2>
        {attempts?.length ? (
          <ul className="plainlist">
            {attempts.map((a) => (
              <li key={a.clientAttemptId} className="reviewrow">
                <div>
                  <h3>{findLesson(a.lessonId)?.lesson.title ?? a.lessonId}</h3>
                  <small>
                    {new Date(a.at).toLocaleString('ko-KR')} · v{a.version}
                  </small>
                </div>
                <b className={a.correct ? 'ok' : 'ng'}>{a.correct ? '정답' : '오답'}</b>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty" style={{ marginTop: 12 }}>
            아직 퀴즈 기록이 없습니다.
          </div>
        )}
      </section>
    </>
  );
}
