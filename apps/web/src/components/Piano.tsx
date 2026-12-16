import { keyStates, pianoKeys, pianoStart } from '@chordnori/visual-engine';

interface PianoProps {
  notes: readonly number[];
  bass?: number;
  /** 눌린 건반에 쓸 음이름 (예: 철자가 다른 E♯). */
  labels?: Readonly<Record<number, string>>;
  start?: number;
  mini?: boolean;
  onKey?: (midi: number) => void;
  label?: string;
}

/** 24건반. 좌표는 visual-engine이 계산한다. */
export function Piano({ notes, bass, labels, start, mini, onKey, label = '건반' }: PianoProps) {
  const keys = pianoKeys(start ?? pianoStart(notes));
  const states = keyStates(notes, bass);
  const interactive = Boolean(onKey);
  const render = (black: boolean) =>
    keys
      .filter((k) => k.black === black)
      .map((k) => {
        const state = states.get(k.midi);
        const text = labels?.[k.midi] ?? k.label;
        return (
          <button
            key={k.midi}
            type="button"
            className={`key${black ? ' black' : ''}${state ? ` ${state}` : ''}`}
            style={black ? { left: `${k.left.toFixed(3)}%` } : undefined}
            data-note={k.midi}
            aria-label={`${k.ariaLabel}${state === 'bass' ? ' 최저음' : ''}`}
            aria-pressed={interactive ? Boolean(state) : undefined}
            tabIndex={interactive ? 0 : -1}
            onClick={onKey ? () => onKey(k.midi) : undefined}
          >
            {black ? (state ? text : '') : text}
          </button>
        );
      });
  const board = (
    <div
      className={`piano${mini ? ' mini' : ''}${interactive ? ' interactive' : ''}`}
      role="group"
      aria-label={label}
    >
      {render(false)}
      {render(true)}
    </div>
  );
  // 누르는 건반은 좁은 화면에서 흰건반 44px을 지키고 가로로 넘긴다 (WCAG 2.5.5 목표 크기)
  return interactive ? <div className="pianoscroll">{board}</div> : board;
}
