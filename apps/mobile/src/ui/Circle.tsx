import { circleArrow, circleNodes, stageCircle } from '@chordnori/visual-engine';
import { Pressable, View } from 'react-native';
import Svg, { Circle as SvgCircle, Path, Polyline, Text as SvgText } from 'react-native-svg';
import { C } from './theme';

const SIZE = 300;

/** 실습용 5도권: 조성을 누르면 상행·하행 이웃을 보여 준다. 각 조성은 44px 이상 터치 영역. */
export function CircleOfFifths({
  selected,
  dir,
  onSelect,
}: {
  selected: number;
  dir: 1 | -1;
  onSelect: (pc: number) => void;
}) {
  const nodes = circleNodes({ cx: SIZE / 2, cy: SIZE / 2, r: 112 });
  const arrow = circleArrow(selected, dir);
  const p = nodes[arrow.from]!;
  const q = nodes[arrow.to]!;
  return (
    <View style={{ width: SIZE, height: SIZE, alignSelf: 'center' }}>
      <Svg width={SIZE} height={SIZE} accessible={false}>
        <SvgCircle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={112}
          fill="none"
          stroke="#e4dff2"
          strokeWidth={22}
        />
        <Path
          d={`M${p.x} ${p.y} Q${SIZE / 2} ${SIZE / 2} ${q.x} ${q.y}`}
          stroke={C.purple}
          strokeWidth={3}
          strokeDasharray="5 4"
          fill="none"
        />
        {nodes.map((n) => {
          const sel = n.pc === selected;
          const next = n.index === arrow.to;
          return (
            <SvgCircle
              key={n.pc}
              cx={n.x}
              cy={n.y}
              r={22}
              fill={sel ? C.purple : next ? '#e3f4ee' : '#fff'}
              stroke={sel ? C.purple : '#d9d4e8'}
            />
          );
        })}
        {nodes.map((n) => (
          <SvgText
            key={`t${n.pc}`}
            x={n.x}
            y={n.y + 5}
            fontSize={14}
            fontWeight="700"
            textAnchor="middle"
            fill={n.pc === selected ? '#fff' : C.ink}
          >
            {n.label}
          </SvgText>
        ))}
        <SvgText
          x={SIZE / 2}
          y={SIZE / 2 - 4}
          fontSize={24}
          fontWeight="800"
          textAnchor="middle"
          fill="#423378"
        >
          {`${p.label} → ${q.label}`}
        </SvgText>
        <SvgText x={SIZE / 2} y={SIZE / 2 + 20} fontSize={12} textAnchor="middle" fill={C.muted}>
          {dir === 1 ? '상행 완전5도' : '하행 완전5도'}
        </SvgText>
      </Svg>
      {nodes.map((n) => (
        <Pressable
          key={`b${n.pc}`}
          accessibilityRole="button"
          accessibilityLabel={`${n.label} 장조`}
          accessibilityState={{ selected: n.pc === selected }}
          onPress={() => onSelect(n.pc)}
          style={{
            position: 'absolute',
            left: n.x - 24,
            top: n.y - 24,
            width: 48,
            height: 48,
            borderRadius: 24,
          }}
        />
      ))}
    </View>
  );
}

/** 숏츠 장면용 작은 5도권. */
export function StageCircle({
  notes,
  dir,
  size = 180,
}: {
  notes: readonly number[];
  dir: 1 | -1;
  size?: number;
}) {
  const r = size * 0.38;
  const { nodes, path, active } = stageCircle(notes, { cx: size / 2, cy: size / 2, r });
  return (
    <Svg
      width={size}
      height={size}
      accessibilityLabel={`5도권 ${dir === 1 ? '상행' : '하행'}: ${path.map((n) => n.label).join(' → ')}`}
    >
      <SvgCircle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#8173ad" />
      {path.length > 1 && (
        <Polyline
          points={path.map((n) => `${n.x},${n.y}`).join(' ')}
          fill="none"
          stroke={C.lavender}
          strokeWidth={3}
        />
      )}
      {nodes.map((n) => {
        const on = active.includes(n.index);
        return (
          <SvgCircle
            key={n.pc}
            cx={n.x}
            cy={n.y}
            r={12}
            fill={on ? C.lavender : '#24263e'}
            stroke="#8173ad"
          />
        );
      })}
      {nodes.map((n) => (
        <SvgText
          key={`t${n.pc}`}
          x={n.x}
          y={n.y + 4}
          fontSize={9}
          fontWeight="700"
          textAnchor="middle"
          fill={active.includes(n.index) ? C.navy : '#cbc7dd'}
        >
          {n.label}
        </SvgText>
      ))}
    </Svg>
  );
}
