import { Heading } from '../components/LessonCard.js';
import { useFindLesson } from '../content/lessons.js';
import { reviewIsDue as isDue, useReviews } from '../learn/queries.js';
import { go, useUi } from '../state.js';

const dueLabel = (iso: string) =>
  `${new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} 예정`;

export function Review() {
  const findLesson = useFindLesson();
  const { data } = useReviews();
  const openQuiz = useUi((s) => s.openQuiz);
  const now = new Date();
  const active = (data ?? [])
    .filter((r) => !r.completed)
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  const done = (data ?? []).filter((r) => r.completed).length;
  const due = active.filter((r) => isDue(r, now));

  return (
    <>
      <Heading
        eyebrow="SMART REVIEW"
        title="기억을 만드는 복습"
        sub="틀린 개념을 다시 확인하고, 복습 간격을 늘려 보세요."
      />
      <div className="grid">
        <div className="card">
          <div className="eyebrow">TODAY</div>
          <h2 className="bignum">{due.length}개</h2>
          <p className="muted">
            지금 복습 · 진행 중 {active.length}개{done ? ` · 복습 끝 ${done}개` : ''}
          </p>
        </div>
        <div className="card">
          <div className="eyebrow">SPACED REPETITION</div>
          <h3 style={{ margin: '6px 0' }}>1일 → 3일 → 7일 → 14일 → 30일</h3>
          <p className="muted">
            틀리면 처음부터, 맞히면 복습 간격이 늘어납니다. 6번 연속 맞히면 복습이 끝나요.
          </p>
        </div>
      </div>
      <section className="section card">
        <div className="sectiontitle">
          <h2>오답노트</h2>
          <small>{active.length}개 개념</small>
        </div>
        {active.length ? (
          <ul className="plainlist">
            {active.map((r) => {
              const now_ = isDue(r, now);
              return (
                <li key={r.key} className="reviewrow">
                  <div>
                    <span className={`label${now_ ? ' done' : ''}`}>
                      {now_ ? '지금 복습 가능' : dueLabel(r.dueAt!)}
                    </span>
                    <h3>{findLesson(r.lessonId)?.lesson.title ?? r.title ?? r.lessonId}</h3>
                    <small>
                      오답 {r.wrongCount}회 · 복습 단계 {r.stage} / 5
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn outlined"
                    onClick={() => openQuiz(r.lessonId, true)}
                  >
                    다시 풀기
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            아직 오답이 없습니다.
            <br />
            학습 후 퀴즈를 풀면 오답노트가 자동으로 만들어집니다.
            <br />
            <button
              type="button"
              className="btn primary"
              style={{ marginTop: 14 }}
              onClick={() => go('shorts')}
            >
              학습 시작
            </button>
          </div>
        )}
      </section>
    </>
  );
}
