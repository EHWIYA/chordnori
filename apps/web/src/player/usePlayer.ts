import { playbackEvents } from '@chordnori/audio-engine';
import { playbackOf, sceneAt } from '@chordnori/content-engine';
import type { PublicLessonV2 } from '@chordnori/content-schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from '../audio/tone-output.js';
import { useUi } from '../state.js';

export const END_MS = 45_000;

/**
 * 45초 숏츠 재생기. 시간은 단조 시계(performance.now)로 재고 장면은 content-engine의 sceneAt으로 정한다.
 * 재생 중 장면이 바뀌면 그 장면의 음을 울린다. 정지·탐색·화면 숨김 때 예약된 음을 정리한다.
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
      useUi.getState().notify('학습을 확인하는 퀴즈에 도전하세요.');
      return;
    }
    raf.current = requestAnimationFrame(loop);
  }, []);

  const play = useCallback(async () => {
    await audio.unlock(); // 사용자 동작 안에서 오디오를 연다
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
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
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

export const formatClock = (ms: number) => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;
