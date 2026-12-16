import { expectedNotes } from '@chordnori/content-engine';
import { chord } from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { LessonCard, Heading } from '../components/LessonCard.js';
import { Piano } from '../components/Piano.js';
import { StageCircle } from '../components/Circle.js';
import { CHAPTERS, useFindLesson, useLessons } from '../content/lessons.js';
import { useCompleted, useSummary } from '../learn/queries.js';
import { go } from '../state.js';

export function Home() {
  const LESSONS = useLessons();
  const findLesson = useFindLesson();
  const { data: s } = useSummary();
  const completed = useCompleted();
  const current = findLesson(s?.lastLessonId) ?? LESSONS[0];
  if (!current) {
    return <div className="empty">아직 배포된 강의가 없습니다.</div>;
  }
  const l = current.lesson;
  const total = LESSONS.length;
  const pct = total ? Math.round(((s?.completed ?? 0) / total) * 100) : 0;
  const recommended = [
    ...LESSONS.filter((v) => !completed.has(v.lesson.id)),
    ...LESSONS.filter((v) => completed.has(v.lesson.id)),
  ].slice(0, 3);

  return (
    <>
      <Heading
        eyebrow="YOUR MUSIC JOURNEY"
        title="음악을 이해하는 시간"
        sub="한 가지 개념을 배우고, 직접 연주하며 기억해 보세요."
      />
      <div className="grid">
        <div className="hero card">
          <div>
            <div className="eyebrow">
              {s?.lastLessonId ? 'CONTINUE LEARNING' : 'START LEARNING'}
            </div>
            <h2>{l.title}</h2>
            <p>{current.desc}</p>
            <button type="button" className="btn primary" onClick={() => go('shorts', l.id)}>
              ▶ {s?.lastLessonId ? '학습 이어가기' : '학습 시작하기'}
            </button>
          </div>
          <div className="hero-piano" aria-hidden="true">
            <div className="heromark">{current.mark}</div>
            {l.visual === 'circle' ? (
              <StageCircle notes={expectedNotes(l, 4)} dir={l.dir} />
            ) : (
              <Piano mini notes={chord(l.root, l.type as ChordQuality).midi} />
            )}
          </div>
        </div>
        <div className="card">
          <div className="sectiontitle">
            <h3>나의 학습</h3>
            <span className="label">LEARN</span>
          </div>
          <div className="row" style={{ gap: 16 }}>
            <div
              className="progress-ring"
              style={{ '--p': `${pct}%` } as React.CSSProperties}
              role="img"
              aria-label={`${total}개 중 ${s?.completed ?? 0}개 완료`}
            >
              <b>
                {s?.completed ?? 0}/{total}
                <small>강의 완료</small>
              </b>
            </div>
            <div>
              <b>오늘도 한 걸음</b>
              <p className="muted">학습과 실습을 이어가세요.</p>
            </div>
          </div>
          <div className="stats">
            <div>
              <small>오답 복습</small>
              <b>{s?.activeReviews ?? 0}개</b>
            </div>
            <div>
              <small>정답률</small>
              <b>{s?.accuracy ?? 0}%</b>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="sectiontitle">
          <h2>추천 학습</h2>
          <button
            type="button"
            className="link"
            onClick={() => go('shorts', LESSONS[0]?.lesson.id)}
          >
            숏츠 전체 →
          </button>
        </div>
        <div className="lessons">
          {recommended.map((v) => (
            <LessonCard key={v.lesson.id} view={v} done={completed.has(v.lesson.id)} />
          ))}
        </div>
      </section>

      <section className="section">
        <div className="sectiontitle">
          <h2>전체 커리큘럼</h2>
          <small>6개 챕터 · {total}강</small>
        </div>
        <ol className="chapters">
          {CHAPTERS.map((c, i) => {
            const list = LESSONS.filter((v) => v.lesson.chapter === i);
            return (
              <li key={c.name} className="card chapter">
                <span className="eyebrow">CHAPTER {i + 1}</span>
                <h3>{c.name}</h3>
                <small>{c.topics.join(' · ')}</small>
                {list.length ? (
                  <ul>
                    {list.map((v) => (
                      <li key={v.lesson.id}>
                        <button
                          type="button"
                          className="chapterlesson"
                          onClick={() => go('shorts', v.lesson.id)}
                        >
                          <span>{v.lesson.title}</span>
                          <span className={`label${completed.has(v.lesson.id) ? ' done' : ''}`}>
                            {completed.has(v.lesson.id) ? '✓ 완료' : '45초'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted soon">준비 중인 챕터입니다.</p>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
