import { playbackEvents } from '@chordnori/audio-engine';
import { playbackOf, sceneAt } from '@chordnori/content-engine';
import type { PublicLessonV2 } from '@chordnori/content-schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { audio } from './audio/rn-output';

export const END_MS = 45_000;
export const formatClock = (ms: number) => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;

/**
 * 45초 숏츠 재생기 (웹과 같은 규칙): 단조 시계(performance.now) + content-engine sceneAt,
 * 장면이 바뀌면 그 장면 음, 정지·탐색·앱 백그라운드 전환 때 예약 음 정리.
 */
export function usePlayer(
  lesson: Pick<PublicLessonV2, 'id' | 'version' | 'steps' | 'topic'>,
  onPlay: () => void,
) {
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const origin = useRef(0);
  const raf = useRef(0);
  const lastScene = useRef(-1);
  const scene = sceneAt(lesson, timeMs);

  const stopLoop = () => cancelAnimationFrame(raf.current);

  const pause = useCallback(() => {
    stopLoop();
    setPlaying(false);
    audio.stopAll();
  }, []);

  const loop = useCallback(() => {
    const t = Math.min(END_MS, performance.now() - origin.current);
    setTimeMs(t);
    if (t >= END_MS) {
      setPlaying(false);
      return;
    }
    raf.current = requestAnimationFrame(loop);
  }, []);

  const play = useCallback(async () => {
    await audio.unlock();
    const t = timeMs >= END_MS ? 0 : timeMs;
    origin.current = performance.now() - t;
    lastScene.current = -1;
    setTimeMs(t);
    setPlaying(true);
    onPlay();
    stopLoop();
    raf.current = requestAnimationFrame(loop);
  }, [timeMs, loop, onPlay]);

  const seek = useCallback(
    (ms: number) => {
      audio.stopAll();
      const t = Math.min(Math.max(ms, 0), END_MS);
      origin.current = performance.now() - t;
      lastScene.current = -1;
      setTimeMs(t);
      if (t >= END_MS) pause();
    },
    [pause],
  );

  useEffect(() => {
    if (!playing || scene.index === lastScene.current) return;
    lastScene.current = scene.index;
    audio.play(playbackEvents(playbackOf(lesson.topic), scene.notes));
  }, [playing, scene.index, scene.notes, lesson.topic]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') pause();
    });
    return () => {
      sub.remove();
      stopLoop();
      audio.stopAll();
    };
  }, [pause]);

  useEffect(() => {
    pause();
    setTimeMs(0);
  }, [lesson.id, lesson.version, pause]);

  return { timeMs, playing, scene, play, pause, seek };
}
