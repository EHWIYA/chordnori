import { chordNoteNames } from '@chordnori/music-engine';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AudioContext } from 'react-native-audio-api';
import Animated, { useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

function playA4() {
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  osc.frequency.value = 440;
  osc.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.3);
}

export default function App() {
  const opacity = useSharedValue(0.4);
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Chordnori Learn</Text>
      <Text>C 코드 구성음: {chordNoteNames('C').join(' ')}</Text>
      <Animated.View style={{ opacity }}>
        <Svg width={48} height={48}>
          <Circle cx={24} cy={24} r={20} fill="#111827" />
        </Svg>
      </Animated.View>
      <Pressable
        onPress={() => {
          opacity.value = withTiming(1);
          playA4();
        }}
      >
        <Text>소리 테스트</Text>
      </Pressable>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  title: { fontSize: 24, fontWeight: 'bold' },
});
