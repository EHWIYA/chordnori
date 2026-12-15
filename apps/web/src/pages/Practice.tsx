import { arpeggioEvents, chordEvents } from '@chordnori/audio-engine';
import {
  CHORD_FORMULAS,
  CHORD_QUALITIES,
  FIFTH_NAMES,
  ROOT_NAMES,
  chord,
  circleNext,
  mod12,
  pitchClassOf,
  spellChord,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { pianoStart } from '@chordnori/visual-engine';
import { playNow } from '../audio/tone-output.js';
import { CircleOfFifths } from '../components/Circle.js';
import { Heading } from '../components/LessonCard.js';
import { Piano } from '../components/Piano.js';
import { useUi } from '../state.js';
import type { PracticeMode } from '../state.js';

const QUALITY_LABEL: Record<ChordQuality, string> = {
  Major: '메이저',
  Minor: '마이너',
  dim: '디미니쉬',
  aug: '어그먼트',
  Maj7: '메이저 7',
  m7: '마이너 7',
  '7': '도미넌트 7',
  'm7♭5': '하프 디미니쉬',
};
const fifthName = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === pc)!;

function useSound() {
  const notify = useUi((s) => s.notify);
  return (events: Parameters<typeof playNow>[0]) =>
    playNow(events).catch(() => notify('오디오를 재생하지 못했습니다.'));
}

function ChordExplorer() {
  const { root, type, inv } = useUi((s) => s.practice);
  const set = useUi((s) => s.setPractice);
  const sound = useSound();
  const v = chord(root, type, inv);
  const spelled = spellChord(ROOT_NAMES[root]!, type);
  const voiced = [...spelled.slice(inv), ...spelled.slice(0, inv)];
  const labels = Object.fromEntries(v.midi.map((m, i) => [m, voiced[i]!]));
  const name = `${ROOT_NAMES[root]} ${type}${inv ? ` / ${voiced[0]}` : ''}`;
  return (
    <div className="grid">
      <div className="card">
        <div className="row">
          <div className="field">
            <label htmlFor="root">근음</label>
            <select id="root" value={root} onChange={(e) => set({ root: Number(e.target.value) })}>
              {ROOT_NAMES.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="type">코드 종류</label>
            <select
              id="type"
              value={type}
              onChange={(e) => set({ type: e.target.value as ChordQuality, inv: 0 })}
            >
              {CHORD_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="inv">전위</label>
            <select id="inv" value={inv} onChange={(e) => set({ inv: Number(e.target.value) })}>
              {CHORD_FORMULAS[type].map((_, i) => (
                <option key={i} value={i}>
                  {i ? `${i}전위` : '기본형'}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="section">
          <div className="eyebrow">CURRENT VOICING</div>
          <div className="chordread" aria-live="polite">
            {name}
          </div>
          <div className="notes">
            {voiced.map((x, i) => (
              <span key={x} className="note">
                {x}
                {i === 0 ? ' · 최저음' : ''}
              </span>
            ))}
          </div>
          <Piano
            notes={v.midi}
            bass={v.midi[0]}
            labels={labels}
            start={pianoStart(v.midi)}
            onKey={(m) => void sound(chordEvents([m]))}
            label="코드 건반"
          />
          <div className="row" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn primary"
              onClick={() => void sound(chordEvents(v.midi))}
            >
              ▶ 코드 듣기
            </button>
            <button
              type="button"
              className="btn outlined"
              onClick={() => void sound(arpeggioEvents(v.midi))}
            >
              음 하나씩 듣기
            </button>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="eyebrow">MUSIC THEORY</div>
        <h2 style={{ margin: '6px 0' }}>{QUALITY_LABEL[type]}의 구조</h2>
        <p className="muted">근음 {ROOT_NAMES[root]}에서 반음 단위로 음을 쌓습니다.</p>
        <div className="notes">
          {CHORD_FORMULAS[type].map((i) => (
            <span key={i} className="note">
              +{i}
            </span>
          ))}
        </div>
        <div className="feedback">
          <b>{inv ? `${inv}전위` : '기본형'}</b>
          <p>
            {inv
              ? `최저음은 ${voiced[0]}이지만 코드의 근음은 ${ROOT_NAMES[root]}로 그대로입니다.`
              : `근음 ${ROOT_NAMES[root]}이 가장 낮은 음입니다.`}
          </p>
        </div>
        <p className="muted fineprint">민트: 최저음 · 보라: 나머지 구성음</p>
      </div>
    </div>
  );
}

function CircleLab() {
  const { circleKey, dir } = useUi((s) => s.practice);
  const set = useUi((s) => s.setPractice);
  const sound = useSound();
  const next = circleNext(circleKey, dir);
  const notes = [60 + circleKey, 60 + next];
  return (
    <div className="grid">
      <div className="card">
        <div className="circlewrap">
          <CircleOfFifths
            selected={circleKey}
            dir={dir}
            onSelect={(pc) => set({ circleKey: pc })}
          />
        </div>
      </div>
      <div className="card">
        <div className="eyebrow">CIRCLE OF FIFTHS</div>
        <h2 style={{ margin: '6px 0' }} aria-live="polite">
          {fifthName(circleKey)} → {fifthName(next)}
        </h2>
        <p className="muted">
          완전5도 {dir === 1 ? '상행은 +7반음(시계 방향)' : '하행은 −7반음(반시계 방향)'}{' '}
          이동입니다.
        </p>
        <div className="tabs" role="group" aria-label="이동 방향" style={{ marginTop: 14 }}>
          {([1, -1] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={dir === d ? 'active' : ''}
              aria-pressed={dir === d}
              onClick={() => set({ dir: d })}
            >
              {d === 1 ? '상행 ↻' : '하행 ↺'}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => void sound(arpeggioEvents(notes))}
          >
            ▶ 이동 듣기
          </button>
          <button type="button" className="btn outlined" onClick={() => set({ circleKey: next })}>
            다음 조성으로
          </button>
        </div>
        <div className="section">
          <Piano
            notes={notes}
            bass={notes[0]}
            labels={{ [notes[0]!]: fifthName(circleKey), [notes[1]!]: fifthName(next) }}
            start={60}
            label="이동 건반"
          />
        </div>
      </div>
    </div>
  );
}

function FreePiano() {
  const free = useUi((s) => s.free);
  const toggle = useUi((s) => s.toggleFree);
  const clear = useUi((s) => s.clearFree);
  const sound = useSound();
  const names = free.map((m) => ROOT_NAMES[mod12(m)]);
  return (
    <div className="card">
      <div className="sectiontitle">
        <h2>자유 건반</h2>
        <small>건반을 눌러 음을 고르고 함께 들어 보세요.</small>
      </div>
      <div className="notes" aria-live="polite">
        {free.length ? (
          names.map((n, i) => (
            <span key={`${n}${free[i]}`} className="note plain">
              {n}
            </span>
          ))
        ) : (
          <span className="muted">선택한 음이 없습니다.</span>
        )}
      </div>
      <Piano
        notes={free}
        start={60}
        onKey={(m) => {
          toggle(m);
          void sound(chordEvents([m]));
        }}
        label="자유 건반"
      />
      <div className="row" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn primary"
          disabled={!free.length}
          onClick={() => void sound(chordEvents(free))}
        >
          ▶ 함께 듣기
        </button>
        <button type="button" className="btn outlined" disabled={!free.length} onClick={clear}>
          모두 지우기
        </button>
      </div>
    </div>
  );
}

const TABS: [PracticeMode, string][] = [
  ['chord', '코드 탐색'],
  ['circle', '5도권'],
  ['free', '자유 건반'],
];

export function Practice() {
  const mode = useUi((s) => s.practice.mode);
  const set = useUi((s) => s.setPractice);
  return (
    <>
      <Heading
        eyebrow="PRACTICE LAB"
        title="직접 연주하며 이해하기"
        sub="코드 구성음, 전위, 5도권의 관계를 눈과 귀로 확인하세요."
      />
      <div className="tabs" role="tablist" aria-label="실습 종류" style={{ marginBottom: 16 }}>
        {TABS.map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? 'active' : ''}
            onClick={() => set({ mode: m })}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'chord' ? <ChordExplorer /> : mode === 'circle' ? <CircleLab /> : <FreePiano />}
      </div>
    </>
  );
}
