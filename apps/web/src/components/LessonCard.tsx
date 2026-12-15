import type { LessonView } from '../content/lessons.js';
import { go } from '../state.js';

export function LessonCard({ view, done }: { view: LessonView; done: boolean }) {
  return (
    <button type="button" className="lesson" onClick={() => go('shorts', view.lesson.id)}>
      <div className={`thumb ${view.theme}`}>
        <b>{view.mark}</b>
      </div>
      <span className={`label${done ? ' done' : ''}`}>
        {done ? '✓ 학습 완료' : `${view.chapterName} · 45초`}
      </span>
      <h3>{view.lesson.title}</h3>
      <small>{view.desc}</small>
    </button>
  );
}

export function Heading({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  return (
    <div className="head">
      <div className="eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      <p className="muted">{sub}</p>
    </div>
  );
}
