import { circleArrow, circleNodes, stageCircle } from '@chordnori/visual-engine';

/** 실습용 5도권: 조성을 고르면 상행·하행 이웃을 화살표로 보여 준다. */
export function CircleOfFifths({
  selected,
  dir,
  onSelect,
}: {
  selected: number;
  dir: 1 | -1;
  onSelect: (pc: number) => void;
}) {
  const nodes = circleNodes({ cx: 180, cy: 180, r: 132 });
  const arrow = circleArrow(selected, dir);
  const p = nodes[arrow.from]!;
  const q = nodes[arrow.to]!;
  return (
    <svg viewBox="0 0 360 360" role="group" aria-label="상행 하행 5도권">
      <defs>
        <marker id="arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
          <path d="M0 0L6 3L0 6Z" fill="#7862d4" />
        </marker>
      </defs>
      <circle cx="180" cy="180" r="132" fill="none" stroke="#e4dff2" strokeWidth="24" />
      <circle cx="180" cy="180" r="91" fill="#f6f3fd" stroke="#e4dff2" />
      <path
        d={`M${p.x} ${p.y} Q180 180 ${q.x} ${q.y}`}
        stroke="#7862d4"
        strokeWidth="3"
        strokeDasharray="5 4"
        fill="none"
        markerEnd="url(#arrow)"
      />
      {nodes.map((n) => {
        const sel = n.pc === selected;
        const next = n.index === arrow.to;
        return (
          <g
            key={n.pc}
            role="button"
            tabIndex={0}
            aria-label={`${n.label} 장조`}
            aria-pressed={sel}
            onClick={() => onSelect(n.pc)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(n.pc);
              }
            }}
          >
            <circle
              cx={n.x}
              cy={n.y}
              r="23"
              fill={sel ? '#7862d4' : next ? '#e3f4ee' : 'white'}
              stroke={sel ? '#7862d4' : '#d9d4e8'}
            />
            <text
              x={n.x}
              y={n.y + 5}
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill={sel ? 'white' : '#36364c'}
            >
              {n.label}
            </text>
          </g>
        );
      })}
      <text x="180" y="169" textAnchor="middle" fontSize="26" fontWeight="800" fill="#423378">
        {p.label} → {q.label}
      </text>
      <text x="180" y="195" textAnchor="middle" fontSize="13" fill="#79738f">
        {dir === 1 ? '상행 완전5도' : '하행 완전5도'}
      </text>
    </svg>
  );
}

/** 숏츠 장면용 작은 5도권: 음표 순서대로 지나는 경로. */
export function StageCircle({ notes, dir }: { notes: readonly number[]; dir: 1 | -1 }) {
  const { nodes, path, active } = stageCircle(notes, { cx: 100, cy: 100, r: 76 });
  return (
    <svg
      viewBox="0 0 200 200"
      className="stagecircle"
      role="img"
      aria-label={`5도권 ${dir === 1 ? '상행' : '하행'}: ${path.map((n) => n.label).join(' → ')}`}
    >
      <circle cx="100" cy="100" r="76" fill="none" stroke="#8173ad" />
      {path.length > 1 && (
        <polyline
          points={path.map((n) => `${n.x},${n.y}`).join(' ')}
          fill="none"
          stroke="#b7a7ff"
          strokeWidth="3"
        />
      )}
      {nodes.map((n) => {
        const on = active.includes(n.index);
        return (
          <g key={n.pc}>
            <circle cx={n.x} cy={n.y} r="13" fill={on ? '#b7a7ff' : '#24263e'} stroke="#8173ad" />
            <text
              x={n.x}
              y={n.y + 4}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill={on ? '#191b2d' : '#cbc7dd'}
            >
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
