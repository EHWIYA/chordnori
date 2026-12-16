import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lessonV2Schema, parseLessonV2Json, toPublicLessonV2 } from '@chordnori/content-schema';
import type { LessonV2, Question, Topic } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  ROOT_NAMES,
  SCALE_FORMULAS,
  chord,
  diatonicChord,
  keySignature,
  mod12,
  pitchClassOf,
  relativeMinor,
} from '@chordnori/music-engine';
import { grade } from '@chordnori/quiz-engine';
import { describe, expect, it } from 'vitest';
import {
  answerSpecOf,
  describeTopic,
  expectedNotesV2,
  generateV2,
  playbackOf,
  practiceOf,
  publishV2,
  questionsOfV2,
  j,
  sceneLabel,
  validateV2,
} from './index.js';
import type { DraftInputV2 } from './index.js';

/**
 * 출시 커리큘럼 계약 (contents/curriculum.json → contents/published/<id>.json).
 * 생성 결과를 바이트 단위로 비교한다. 갱신: UPDATE_FIXTURES=1 pnpm --filter @chordnori/content-engine test
 */
const contents = fileURLToPath(new URL('../../../contents/', import.meta.url));
const UPDATE = process.env.UPDATE_FIXTURES === '1';
const curriculum = JSON.parse(readFileSync(`${contents}curriculum.json`, 'utf8')) as DraftInputV2[];
const toJson = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const lessons = curriculum.map((c) => publishV2(generateV2(c), 1));
const pcs = (notes: readonly number[]) => [...new Set(notes.map(mod12))].sort((a, b) => a - b);

/** 정답 스펙으로 맞는 답을 만든다 (채점이 정답을 맞다고 하는지 확인용). */
function rightAnswer(q: Question) {
  switch (q.type) {
    case 'choice':
      return { type: 'choice' as const, index: q.answer };
    case 'ox':
      return { type: 'ox' as const, value: q.answer };
    case 'pitch-set':
      return { type: 'pitch-set' as const, notes: q.answer.map((pc) => 60 + pc) };
    case 'bass':
      return { type: 'bass' as const, note: 48 + q.answer };
  }
}

/** 검수용 문항표 (docs/qa/6단계-문항표.md). 배포본에서 만들고 테스트가 같은지 본다. */
function questionTable(ls: readonly LessonV2[]): string {
  const cell = (t: string) => t.replace(/\|/gu, '\\|');
  const pcName = (pc: number) => ROOT_NAMES[pc]!;
  const answerText = (q: Question) =>
    q.type === 'choice'
      ? q.options[q.answer]!
      : q.type === 'ox'
        ? q.answer
          ? 'O'
          : 'X'
        : q.type === 'bass'
          ? pcName(q.answer)
          : q.answer.map(pcName).join(' ');
  const TYPE = { choice: '객관식', ox: 'OX', 'pitch-set': '구성음', bass: '최저음' } as const;
  const out = [
    '# 6단계 출시 문항표 (자동 생성)',
    '',
    '`contents/published`에서 만든다. 고치면 `UPDATE_FIXTURES=1 pnpm --filter @chordnori/content-engine test`로 다시 만든다.',
    `강의 ${ls.length}개 · 문항 ${ls.reduce((n, l) => n + l.questions.length, 0)}개.`,
  ];
  for (const l of ls) {
    out.push('', `## ${l.chapter + 1}장 · ${l.title} (\`${l.id}\`)`, '');
    out.push('| # | 유형 | 문제 | 정답 | 해설 |', '| --- | --- | --- | --- | --- |');
    for (const q of l.questions) {
      out.push(
        `| ${q.id} | ${TYPE[q.type]} | ${cell(q.prompt)} | ${cell(answerText(q))} | ${cell(q.explanation)} |`,
      );
    }
  }
  return `${out.join('\n')}\n`;
}
const tablePath = fileURLToPath(new URL('../../../docs/qa/6단계-문항표.md', import.meta.url));

describe('커리큘럼 30강 · 150문항 (명세 1장·10장 6단계)', () => {
  it('검수용 문항표가 배포본과 같다', () => {
    if (UPDATE) writeFileSync(tablePath, questionTable(lessons));
    expect(readFileSync(tablePath, 'utf8')).toBe(questionTable(lessons));
  });

  it('6챕터 × 5강 = 30강, 문항 150개, 유형 4종이 모두 있다', () => {
    expect(lessons).toHaveLength(30);
    expect([0, 1, 2, 3, 4, 5].map((ch) => lessons.filter((l) => l.chapter === ch).length)).toEqual([
      5, 5, 5, 5, 5, 5,
    ]);
    const qs = lessons.flatMap((l) => l.questions);
    expect(qs.length).toBeGreaterThanOrEqual(150);
    const types = new Set(qs.map((q) => q.type));
    expect([...types].sort()).toEqual(['bass', 'choice', 'ox', 'pitch-set']);
    expect(new Set(lessons.map((l) => l.id)).size).toBe(30);
  });

  it('모든 강의가 계약·음표 공식 검증을 통과하고 128KB 아래다', () => {
    for (const l of lessons) {
      expect(validateV2(l)).toMatchObject({ ok: true });
      expect(Buffer.byteLength(toJson(l))).toBeLessThan(128 * 1024);
    }
  });

  it('모든 문제의 정답 스펙으로 채점하면 정답이고, 다른 답은 오답이다', () => {
    for (const l of lessons) {
      for (const pq of questionsOfV2(l)) {
        const q = l.questions[pq.sortOrder]!;
        const gq = {
          questionId: q.id,
          version: 1,
          ruleVersion: pq.ruleVersion,
          answerSpec: pq.answerSpec,
          explanation: q.explanation,
        };
        expect(grade(gq, rightAnswer(q)).correct, `${l.id} ${q.id}`).toBe(true);
        if (q.type === 'choice')
          expect(grade(gq, { type: 'choice', index: (q.answer + 1) % 4 }).correct).toBe(false);
        if (q.type === 'ox')
          expect(grade(gq, { type: 'ox', value: !q.answer }).correct).toBe(false);
        if (q.type === 'bass')
          expect(grade(gq, { type: 'bass', note: 60 + mod12(q.answer + 1) }).correct).toBe(false);
        if (q.type === 'pitch-set') {
          const extra = [...Array(12).keys()].find((pc) => !q.answer.includes(pc))!;
          const more = [...q.answer, extra].map((x) => 60 + x);
          expect(grade(gq, { type: 'pitch-set', notes: more }).correct).toBe(false);
          const fewer = q.answer.slice(1).map((x) => 60 + x);
          if (fewer.length)
            expect(grade(gq, { type: 'pitch-set', notes: fewer }).correct).toBe(false);
        }
      }
    }
  });

  it('OX는 참·거짓이 섞여 있다', () => {
    const ox = lessons.flatMap((l) => l.questions).filter((q) => q.type === 'ox') as Extract<
      Question,
      { type: 'ox' }
    >[];
    const trues = ox.filter((q) => q.answer).length;
    expect(trues).toBeGreaterThan(ox.length * 0.2);
    expect(trues).toBeLessThan(ox.length * 0.8);
  });

  it('공개 DTO에는 정답·해설이 없다', () => {
    for (const l of lessons) {
      const json = JSON.stringify(toPublicLessonV2(l).questions);
      expect(json).not.toContain('"answer"');
      expect(json).not.toContain('explanation');
    }
  });

  it('published 파일과 바이트 단위로 같다', () => {
    const dir = `${contents}published/`;
    if (UPDATE) {
      mkdirSync(dir, { recursive: true });
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
        if (!lessons.some((l) => `${l.id}.json` === f))
          throw new Error(`커리큘럼에 없는 파일: ${f}`);
      }
      for (const l of lessons) writeFileSync(`${dir}${l.id}.json`, toJson(l));
    }
    expect(
      readdirSync(dir)
        .filter((x) => x.endsWith('.json'))
        .sort(),
    ).toEqual(lessons.map((l) => `${l.id}.json`).sort());
    for (const l of lessons) {
      const path = `${dir}${l.id}.json`;
      expect(existsSync(path), path).toBe(true);
      const text = readFileSync(path, 'utf8');
      expect(text, l.id).toBe(toJson(l));
      expect(parseLessonV2Json(text)).toEqual(l);
    }
  });
});

const byId = (id: string) => lessons.find((l) => l.id === id)!;
const q = <T extends Question['type']>(l: LessonV2, type: T, n = 0) =>
  l.questions.filter((x) => x.type === type)[n] as Extract<Question, { type: T }>;

describe('주제별 화성학 정답 (독립 계산과 대조)', () => {
  it('코드: 구성음 고르기 = 반음 공식, 1전위 최저음 = 3음', () => {
    for (const id of [
      'c-major',
      'a-minor',
      'b-diminished',
      'c-augmented',
      'c-major-7',
      'd-minor-7',
      'g-dominant-7',
      'b-half-diminished-7',
    ]) {
      const l = byId(id);
      const t = l.topic as Extract<Topic, { kind: 'chord' }>;
      expect(q(l, 'pitch-set').answer, id).toEqual(
        pcs(CHORD_FORMULAS[t.quality].map((i) => t.root + i)),
      );
      expect(q(l, 'bass').answer, id).toBe(mod12(t.root + CHORD_FORMULAS[t.quality][1]!));
    }
  });

  it('전위: 최저음 = 전위한 보이싱의 첫 음', () => {
    for (const id of [
      'c-major-root-position',
      'c-major-first-inversion',
      'c-major-second-inversion',
      'f-major-top-root',
    ]) {
      const l = byId(id);
      const t = l.topic as Extract<Topic, { kind: 'inversion' }>;
      expect(q(l, 'bass').answer, id).toBe(chord(t.root, t.quality, t.inversion).bass);
    }
    // 탑루트: F 메이저 1전위의 맨 위 음은 근음 F
    const top = chord(5, 'Major', 1).midi.at(-1)!;
    expect(mod12(top)).toBe(5);
  });

  it('음계·관계조·조표·다이어토닉', () => {
    expect(q(byId('c-major-scale'), 'pitch-set').answer).toEqual(
      pcs(SCALE_FORMULAS.major.map((i) => i)),
    );
    expect(q(byId('a-minor-scale'), 'pitch-set').answer).toEqual(
      pcs(SCALE_FORMULAS.minor.map((i) => 9 + i)),
    );
    expect(q(byId('relative-keys'), 'bass').answer).toBe(relativeMinor(0));
    expect(q(byId('d-major-key-signature'), 'pitch-set').answer).toEqual(
      pcs(keySignature(2).accidentals.map(pitchClassOf)),
    );
    expect(q(byId('diatonic-chords'), 'bass').answer).toBe(diatonicChord(0, 4).root);
    const v = diatonicChord(0, 5);
    expect(q(byId('diatonic-chords'), 'pitch-set').answer).toEqual(
      pcs(chord(v.root, v.quality).midi),
    );
  });

  it('음정·5도권·가이드 톤·기능·진행', () => {
    expect(q(byId('half-whole-step'), 'bass').answer).toBe(5); // E + 반음 = F
    expect(q(byId('major-third'), 'bass').answer).toBe(4); // C + 4 = E
    expect(q(byId('circle-c-up'), 'bass').answer).toBe(7);
    expect(q(byId('circle-c-down'), 'bass').answer).toBe(5);
    expect(q(byId('g7-guide-tones'), 'pitch-set').answer).toEqual([5, 11]); // B, F
    expect(q(byId('dominant'), 'bass').answer).toBe(7);
    expect(q(byId('subdominant'), 'bass').answer).toBe(5);
    expect(q(byId('ii-v-i'), 'bass').answer).toBe(2);
    expect(q(byId('descending-fifths'), 'bass').answer).toBe(9);
  });
});

describe('v2 생성기 규칙', () => {
  it('같은 입력이면 같은 초안 (결정적)', () => {
    expect(generateV2(curriculum[6]!)).toEqual(generateV2(curriculum[6]!));
  });

  it('구간 음표: 질문 1음, 원리 2음, 이후 전체 (보이스 리딩은 공통음 → I → IV)', () => {
    expect(
      [0, 1, 2].map((i) => expectedNotesV2({ kind: 'chord', root: 0, quality: 'Major' }, i)),
    ).toEqual([[60], [60, 64], [60, 64, 67]]);
    expect([0, 1, 3].map((i) => expectedNotesV2({ kind: 'voicelead', root: 0 }, i))).toEqual([
      [60],
      [60, 64, 67],
      [60, 65, 69],
    ]);
  });

  it('공식과 다른 음표나 불가능한 전위는 검증에서 거부한다', () => {
    const l = structuredClone(byId('c-major'));
    l.steps[2]!.notes = [60, 63, 67];
    expect(validateV2(l)).toMatchObject({ ok: false, errors: [{ path: 'steps.2.notes' }] });
    const bad = {
      ...structuredClone(byId('c-major')),
      topic: { kind: 'inversion', root: 0, quality: 'Major', inversion: 3 },
    };
    expect(validateV2(bad).ok).toBe(false);
  });

  it('재생 방식과 표시 문구', () => {
    expect(playbackOf({ kind: 'chord', root: 0, quality: 'Major' })).toBe('chord');
    expect(playbackOf({ kind: 'scale', root: 0, mode: 'major' })).toBe('arpeggio');
    expect(describeTopic({ kind: 'progression', root: 0, degrees: [2, 5, 1] })).toEqual({
      mark: 'ii–V–I',
      desc: 'Dm → G → C',
    });
    expect(
      sceneLabel({ kind: 'inversion', root: 0, quality: 'Major', inversion: 1 }, [64, 67]),
    ).toBe('E · G');
    expect(sceneLabel({ kind: 'circle', root: 0, dir: -1 }, [60, 65, 70])).toBe('C → F → B♭');
    expect(sceneLabel({ kind: 'progression', root: 0, degrees: [2, 5, 1] }, [62, 67])).toBe(
      'Dm → G',
    );
    expect(sceneLabel({ kind: 'diatonic', root: 0 }, [60, 62, 64])).toBe('C · Dm · Em');
  });

  it('practiceOf: 주제에 맞는 실습 대상 (모든 커리큘럼 주제에서 정의됨)', () => {
    expect(practiceOf({ kind: 'circle', root: 0, dir: -1 })).toEqual({
      mode: 'circle',
      root: 0,
      dir: -1,
    });
    expect(practiceOf({ kind: 'progression', root: 0, degrees: [2, 5, 1] })).toEqual({
      mode: 'chord',
      root: 2,
      quality: 'Minor',
      inversion: 0,
    });
    expect(practiceOf({ kind: 'voicelead', root: 0 })).toEqual({
      mode: 'chord',
      root: 5,
      quality: 'Major',
      inversion: 2,
    });
    for (const c of curriculum) expect(practiceOf(c.topic).mode).toMatch(/^(circle|chord)$/u);
  });

  it('answerSpecOf: 문제 유형을 채점 스펙으로', () => {
    expect(
      answerSpecOf({ id: 'q1', type: 'bass', prompt: 'p', answer: 4, explanation: 'e' }),
    ).toEqual({ type: 'bass', pitchClass: 4 });
    expect(
      answerSpecOf({ id: 'q1', type: 'pitch-set', prompt: 'p', answer: [0, 4], explanation: 'e' }),
    ).toEqual({ type: 'pitch-set', pitchClasses: [0, 4] });
  });

  it('배포본 계약 스키마와 같은 모양', () => {
    for (const l of lessons) expect(lessonV2Schema.parse(l)).toEqual(l);
  });
});

describe('조사 j()', () => {
  it('음이름·임시표·숫자·한글 받침에 맞춘다', () => {
    expect([
      j('G', '이'),
      j('E♭', '이'),
      j('F♯', '을'),
      j('B', '은'),
      j('G7', '이다'),
      j('Dm', '와'),
      j('토닉', '을'),
      j('도미넌트', '을'),
    ]).toEqual(['G가', 'E♭이', 'F♯을', 'B는', 'G7이다', 'Dm과', '토닉을', '도미넌트를']);
  });
});
