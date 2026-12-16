import { keyStates, pianoStart } from '@chordnori/visual-engine';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { keyboardLayout } from '../logic/keyboard';
import { C } from './theme';

/**
 * 24건반 (좌표는 visual-engine). 누를 수 있으면 흰건반을 44px 이상으로 두고 가로 스크롤한다.
 * 각 건반은 접근성 버튼으로 노출된다.
 */
export function Piano({
  notes,
  bass,
  start,
  height = 150,
  onKey,
  label = '건반',
}: {
  notes: readonly number[];
  bass?: number;
  start?: number;
  height?: number;
  onKey?: (midi: number) => void;
  label?: string;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const states = keyStates(notes, bass);
  const layout = width
    ? keyboardLayout(start ?? pianoStart(notes), width, height, Boolean(onKey))
    : null;

  const keys = layout?.rects.map((k) => {
    const state = states.get(k.midi);
    const fill = state === 'bass' ? C.mint : state ? C.lavender : k.black ? C.navy : '#fff';
    return { k, state, fill };
  });

  const board = layout && keys && (
    <View style={{ width: layout.width, height }}>
      <Svg width={layout.width} height={height} accessible={false}>
        {keys
          .sort((a, b) => Number(a.k.black) - Number(b.k.black))
          .map(({ k, fill }) => (
            <Rect
              key={k.midi}
              x={k.x}
              y={0}
              width={k.w}
              height={k.h}
              fill={fill}
              stroke={C.line}
              strokeWidth={1}
              rx={k.black ? 3 : 5}
            />
          ))}
        {keys
          .filter(({ k, state }) => !k.black || state)
          .map(({ k, state }) => (
            <SvgText
              key={`t${k.midi}`}
              x={k.x + k.w / 2}
              y={k.h - 10}
              fontSize={11}
              fontWeight="700"
              textAnchor="middle"
              fill={k.black && !state ? '#fff' : C.ink}
            >
              {k.label}
            </SvgText>
          ))}
      </Svg>
      {onKey &&
        // 흰건반 → 검은건반 순서로 겹쳐 둔 투명 터치 영역 (검은건반이 위)
        keys
          .sort((a, b) => Number(a.k.black) - Number(b.k.black))
          .map(({ k, state }) => (
            // Pressable은 스크롤 중의 터치를 누름으로 치지 않는다
            <Pressable
              key={`p${k.midi}`}
              accessibilityRole="button"
              accessibilityLabel={`${k.ariaLabel}${state === 'bass' ? ' 최저음' : ''}`}
              accessibilityState={{ selected: Boolean(state) }}
              onPress={() => onKey(k.midi)}
              style={{ position: 'absolute', left: k.x, top: 0, width: k.w, height: k.h }}
            />
          ))}
    </View>
  );

  return (
    <View onLayout={onLayout} accessibilityLabel={label} style={{ width: '100%' }}>
      {layout?.scrolls ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          accessibilityLabel={`${label} (옆으로 넘기기)`}
        >
          {board}
        </ScrollView>
      ) : (
        board
      )}
    </View>
  );
}
