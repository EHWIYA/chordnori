import { STEP_TIMES } from '@chordnori/content-schema';
import { playbackEvents } from '@chordnori/audio-engine';
import { playbackOf, practiceOf, sceneLabel, visualOf } from '@chordnori/content-engine';
import { useCallback } from 'react';
import { playNow } from '../audio/tone-output.js';
import { StageCircle } from '../components/Circle.js';
import { Heading, LessonCard } from '../components/LessonCard.js';
import { Piano } from '../components/Piano.js';
import type { PublicLessonV2 } from '@chordnori/content-schema';
import { useFindLesson, useLessonPayload, useLessons } from '../content/lessons.js';
import type { LessonView } from '../content/lessons.js';
import { useCompleted, useMarkStarted } from '../learn/queries.js';
import { END_MS, formatClock, usePlayer } from '../player/usePlayer.js';
import { go, useUi } from '../state.js';

export function Shorts({ id }: { id: string | null }) {
  const LESSONS = useLessons();
  const view = useFindLesson()(id) ?? LESSONS[0];
  const payload = useLessonPayload(view?.lesson.id ?? '', view?.lesson.version ?? 0);
  if (!view) return <div className="empty">아직 배포된 강의가 없습니다.</div>;
  if (payload.isError) {
    return (
      <div className="empty" role="alert">
        강의를 불러오지 못했습니다.{' '}
        <button type="button" className="link" onClick={() => void payload.refetch()}>
          다시 시도
        </button>
      </div>
    );
  }
  if (!payload.data)
    return (
      <div className="empty" aria-busy="true">
        강의를 불러오는 중…
      </div>
    );
  return (
    <ShortsPlayer
      key={`${view.lesson.id}@${view.lesson.version}`}
      view={view}
      l={payload.data.lesson}
      others={LESSONS}
    />
  );
}

function ShortsPlayer({
  view,
  l,
  others,
}: {
  view: LessonView;
  l: PublicLessonV2;
  others: readonly LessonView[];
}) {
  const completed = useCompleted();
  const started = useMarkStarted();
  const notify = useUi((s) => s.notify);
  const openQuiz = useUi((s) => s.openQuiz);
  const setPractice = useUi((s) => s.setPractice);
  const target = view.lesson;
  const onPlay = useCallback(
    () => started.mutate({ id: target.id, version: target.version, versionId: target.versionId }),
    [started, target],
  );
  const { timeMs, playing, scene, play, pause, seek } = usePlayer(l, onPlay);

  const visual = visualOf(l.topic);
  const practice = practiceOf(l.topic);
  const hear = () =>
    playNow(playbackEvents(playbackOf(l.topic), scene.notes)).catch(() =>
      notify('오디오를 재생하지 못했습니다.'),
    );
  const toPractice = () => {
    pause();
    setPractice(
      practice.mode === 'circle'
        ? { mode: 'circle', circleKey: practice.root, dir: practice.dir }
        : { mode: 'chord', root: practice.root, type: practice.quality, inv: practice.inversion },
    );
    go('practice');
  };
  const quiz = () => {
    pause();
    openQuiz(l.id);
  };

  return (
    <>
      <Heading
        eyebrow="SHORT LESSONS"
        title="45초로 이해하는 화성학"
        sub="짧은 설명을 보고, 실습과 퀴즈로 연결하세요."
      />
      <div className="shortgrid">
        <div className="player dark" aria-label="숏츠 재생기">
          <div className="row between">
            <span className="eyebrow">CHORDNORI ORIGINAL</span>
            <span id="clock" aria-label="재생 시간">
              {formatClock(timeMs)} / 0:45
            </span>
          </div>
          <div className="visualstage" data-scene={scene.index}>
            <div className="eyebrow">
              0{scene.index + 1} / {scene.kind}
            </div>
            <div className="bigchord">{sceneLabel(l.topic, scene.notes)}</div>
            {visual === 'circle' ? (
              <StageCircle notes={scene.notes} dir={l.topic.kind === 'circle' ? l.topic.dir : 1} />
            ) : (
              <Piano mini notes={scene.notes} label="장면 건반" />
            )}
          </div>
          <div className="captionbox" aria-live="polite">
            {scene.caption}
          </div>
          <input
            className="range"
            type="range"
            min={0}
            max={END_MS}
            step={100}
            value={timeMs}
            aria-label="재생 위치"
            aria-valuetext={`${Math.floor(timeMs / 1000)}초`}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <div className="row between">
            <button
              type="button"
              className="btn primary"
              onClick={() => (playing ? pause() : void play())}
            >
              {playing ? 'Ⅱ 일시정지' : timeMs >= END_MS ? '↺ 다시 재생' : '▶ 재생'}
            </button>
            <button type="button" className="btn" onClick={() => void hear()}>
              ♫ 소리 듣기
            </button>
            <button type="button" className="btn" aria-label="처음으로" onClick={() => seek(0)}>
              ↺
            </button>
          </div>
        </div>
        <div>
          <div className="card">
            <div className="eyebrow">{view.chapterName} / 45초</div>
            <h2 style={{ margin: '5px 0' }}>{l.title}</h2>
            <p className="muted">{view.desc}</p>
            {view.prerequisite && <p className="prereq">선행 개념: {view.prerequisite}</p>}
            <div className="steps">
              {l.steps.map((s, i) => (
                <button
                  key={s.kind}
                  type="button"
                  className={`step${scene.index === i ? ' active' : ''}`}
                  aria-current={scene.index === i ? 'step' : undefined}
                  onClick={() => seek(STEP_TIMES[i]! * 1000)}
                >
                  <b>{String(STEP_TIMES[i]).padStart(2, '0')}초</b>
                  <span>{s.kind}</span>
                  <small>›</small>
                </button>
              ))}
            </div>
            <div className="row" style={{ marginTop: 15 }}>
              <button type="button" className="btn outlined" onClick={toPractice}>
                {practice.mode === 'circle' ? '5도권 실습' : '건반 실습'}
              </button>
              <button type="button" className="btn primary" onClick={quiz}>
                퀴즈 도전 →
              </button>
              {completed.has(l.id) && <span className="label done">✓ 학습 완료</span>}
            </div>
          </div>
          <section className="section">
            <div className="sectiontitle">
              <h2>다른 학습</h2>
            </div>
            <div className="lessons two">
              {others
                .filter((v) => v.lesson.id !== l.id)
                .map((v) => (
                  <LessonCard key={v.lesson.id} view={v} done={completed.has(v.lesson.id)} />
                ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
