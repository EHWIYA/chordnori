import {
  STEP_KINDS,
  STEP_TIMES,
  draftV2Schema,
  lessonV2Schema,
  toPublicQuestion,
} from '@chordnori/content-schema';
import type { DraftV2, LessonV2, Question, Topic } from '@chordnori/content-schema';
import {
  CHORD_FORMULAS,
  CHORD_QUALITIES,
  FIFTH_NAMES,
  ROOT_NAMES,
  SCALE_FORMULAS,
  chord,
  diatonicChord,
  intervalName,
  keySignature,
  mod12,
  pitchClassOf,
  relativeMinor,
  scale,
  spellChord,
} from '@chordnori/music-engine';
import type { ChordQuality } from '@chordnori/music-engine';
import { QUIZ_RULE_VERSION, generate as generateQuestion } from '@chordnori/quiz-engine';
import type { AnswerSpec } from '@chordnori/quiz-engine';

/** v2 Studio 입력: ID·제목·챕터·주제. */
export interface DraftInputV2 {
  id: string;
  title: string;
  chapter: number;
  topic: Topic;
}

export type Playback = 'chord' | 'arpeggio';

/** 받침 유무 (음이름 C~B는 받침 없음, ♭·♯·숫자 0·1·3·6·7·8·m·I는 받침 있음). */
function hasBatchim(word: string): boolean {
  const c = word.trim().at(-1) ?? '';
  if (/[가-힣]/u.test(c)) return (c.charCodeAt(0) - 0xac00) % 28 !== 0;
  return '♭♯013678mI'.includes(c);
}
const JOSA: Record<string, [string, string]> = {
  이다: ['이다', '다'],
  이: ['이', '가'],
  을: ['을', '를'],
  은: ['은', '는'],
  와: ['과', '와'],
};
/** 단어에 맞는 조사를 붙인다: j('E♭', '이') → 'E♭이', j('G', '이') → 'G가'. */
export const j = (word: string | undefined, josa: keyof typeof JOSA): string => {
  if (word === undefined) throw new Error('조사를 붙일 단어가 없습니다');
  return word + JOSA[josa]![hasBatchim(word) ? 0 : 1];
};

const R = (pc: number) => ROOT_NAMES[mod12(pc)]!;
const F = (pc: number) => FIFTH_NAMES.find((n) => pitchClassOf(n) === mod12(pc))!;
const JOIN = ' · ';
const QUALITY_KO: Record<ChordQuality, string> = {
  Major: '메이저',
  Minor: '마이너',
  dim: '디미니쉬',
  aug: '어그먼트',
  Maj7: '메이저 7',
  m7: '마이너 7',
  '7': '도미넌트 7',
  'm7♭5': '하프 디미니쉬',
};
const chordSymbol = (root: number, q: ChordQuality) =>
  `${R(root)}${q === 'Major' ? '' : q === 'Minor' ? 'm' : q === 'dim' ? 'dim' : q === 'aug' ? 'aug' : q === '7' ? '7' : q}`;
/** 화면 이름: 3화음은 'C Major', 7th는 'G7'·'Dm7'처럼 코드 기호로. */
const chordName = (root: number, q: ChordQuality) =>
  CHORD_FORMULAS[q].length === 3 ? `${R(root)} ${q}` : chordSymbol(root, q);
const FORMS = ['기본형', '1전위', '2전위', '3전위'] as const;
const TONE_NAMES = ['근음', '3음', '5음', '7음'] as const;

/** 결정적 의사난수 (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 문자열에서 32비트 seed를 만든다 (FNV-1a). */
export function seedOf(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const uniquePcs = (notes: readonly number[]) =>
  [...new Set(notes.map(mod12))].sort((a, b) => a - b);

/** 문제 만들기 도구. id는 q1부터 차례로 붙는다. */
class Q {
  readonly list: Question[] = [];
  constructor(private readonly next: () => number) {}

  private id() {
    return `q${this.list.length + 1}`;
  }

  /** 객관식: 오답 후보에서 정답·중복을 빼고 3개를 고른다. 모자라면 예외(생성 규칙 오류). */
  choice(prompt: string, correct: string, candidates: readonly string[], explanation: string) {
    const wrong = [...new Set(candidates.filter((c) => c !== correct))];
    if (wrong.length < 3) throw new Error(`오답 보기가 모자랍니다: ${prompt}`);
    const options = shuffle([correct, ...shuffle(wrong, this.next).slice(0, 3)], this.next);
    this.list.push({
      id: this.id(),
      type: 'choice',
      prompt,
      options,
      answer: options.indexOf(correct),
      explanation,
    });
  }

  /** OX: 참 문장과 거짓 문장 중 하나를 seed로 고른다. */
  ox(truth: string, falsehood: string, explanation: string) {
    const answer = this.next() < 0.5;
    this.list.push({
      id: this.id(),
      type: 'ox',
      prompt: answer ? truth : falsehood,
      answer,
      explanation,
    });
  }

  pitchSet(prompt: string, notes: readonly number[], explanation: string) {
    this.list.push({
      id: this.id(),
      type: 'pitch-set',
      prompt,
      answer: uniquePcs(notes),
      explanation,
    });
  }

  bass(prompt: string, pc: number, explanation: string) {
    this.list.push({ id: this.id(), type: 'bass', prompt, answer: mod12(pc), explanation });
  }

  /** quiz-engine이 만든 객관식(v1 규칙)을 그대로 쓴다. */
  fromEngine(g: ReturnType<typeof generateQuestion>, rename?: [string, string]) {
    if (g.answerSpec.type !== 'choice') throw new Error('객관식만 받습니다');
    this.list.push({
      id: this.id(),
      type: 'choice',
      prompt: rename ? g.prompt.replace(rename[0], rename[1]) : g.prompt,
      options: [...g.options],
      answer: g.answerSpec.answer,
      explanation: g.explanation,
    });
  }
}

interface Facts {
  /** 썸네일 큰 글자. */
  mark: string;
  desc: string;
  /** 주제의 핵심 음 (MIDI, 보여 주는 순서). */
  notes: number[];
  /** 구간별 음표를 따로 정할 때 (보이스 리딩). */
  steps?: number[][];
  playback: Playback;
  visual: 'piano' | 'circle';
  captions: [string, string, string, string, string];
  questions: (q: Q) => void;
}

const midiOf = (root: number, offsets: readonly number[]) =>
  offsets.map((i) => 60 + mod12(root) + i);

function facts(t: Topic): Facts {
  switch (t.kind) {
    case 'naturals': {
      const notes = [60, 62, 64, 65, 67, 69, 71];
      return {
        mark: 'C D E F G A B',
        desc: '건반의 기준이 되는 일곱 음이름',
        notes,
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          '건반의 흰건반에는 어떤 이름이 붙을까요?',
          '검은건반 두 개 묶음 바로 왼쪽 흰건반이 C입니다.',
          'C · D · E · F · G · A · B, 일곱 음이 옥타브마다 되풀이됩니다.',
          'C부터 B까지 차례로 들어보세요.',
          '정리: 흰건반은 C D E F G A B. 이제 퀴즈로 확인해요.',
        ],
        questions: (q) => {
          q.choice(
            'C 바로 오른쪽 흰건반의 이름은?',
            'D',
            ['E', 'B', 'F', 'A'],
            '음이름은 C D E F G A B 순서입니다. C 다음은 D입니다.',
          );
          q.bass('건반에서 E를 고르세요.', 4, 'E는 검은건반 두 개 묶음의 오른쪽 끝 흰건반입니다.');
          q.ox(
            'E와 F 사이에는 검은건반이 없다.',
            'E와 F 사이에는 검은건반이 하나 있다.',
            'E–F와 B–C는 반음이라 사이에 검은건반이 없습니다.',
          );
          q.pitchSet(
            '흰건반 일곱 음을 모두 고르세요.',
            notes,
            '흰건반은 C D E F G A B 일곱 음입니다.',
          );
          q.choice(
            '음이름 순서에서 G 다음 음은?',
            'A',
            ['F', 'B', 'C', 'E'],
            'G 다음은 A이고, B 다음에 다시 C가 옵니다.',
          );
        },
      };
    }

    case 'interval': {
      const { root, semitones: s } = t;
      const top = root + s;
      const name = intervalName(s);
      const notes = [60 + mod12(root), 60 + mod12(root) + s];
      const near = [s - 1, s + 1, s - 2, s + 2, s + 3, s - 3]
        .filter((x) => x >= 1 && x <= 12)
        .slice(0, 4)
        .map(intervalName);
      return {
        mark: `${R(root)} → ${R(top)}`,
        desc: `반음 ${s}개 = ${name}`,
        notes,
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${R(root)}에서 ${R(top)}까지는 얼마나 떨어져 있을까요?`,
          '바로 옆 건반까지가 반음, 반음 두 개가 온음입니다.',
          `${R(root)}에서 반음 ${s}개를 올라가면 ${R(top)}입니다.`,
          '두 음을 차례로 들어보세요.',
          `정리: ${R(root)}–${j(R(top), '은')} 반음 ${s}개, ${name}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${R(root)}–${R(top)}의 음정은?`,
            name,
            near,
            `${R(root)}에서 ${R(top)}까지 반음 ${s}개이므로 ${name}입니다.`,
          );
          q.bass(
            `${R(root)}에서 반음 ${s}개 위의 음을 고르세요.`,
            top,
            `${R(root)}에서 반음 ${s}개 위는 ${R(top)}입니다.`,
          );
          q.ox(
            `${j(name, '은')} 반음 ${s}개다.`,
            `${j(name, '은')} 반음 ${s + 1}개다.`,
            `${j(name, '은')} 반음 ${s}개입니다.`,
          );
          q.choice(
            `${R(root)}에서 ${name} 위의 음은?`,
            R(top),
            [R(top - 1), R(top + 1), R(top + 2), R(top - 2)],
            `${R(root)}에서 반음 ${s}개를 올라가면 ${R(top)}입니다.`,
          );
          q.pitchSet(
            `${j(R(root), '와')} ${R(top)} 두 음을 고르세요.`,
            notes,
            `${j(R(root), '와')} ${j(R(top), '은')} ${name} 관계입니다.`,
          );
        },
      };
    }

    case 'scale': {
      const { root, mode } = t;
      const formula = SCALE_FORMULAS[mode];
      const spelled = scale(R(root), mode);
      const label = mode === 'major' ? '메이저' : '내추럴 마이너';
      const name = `${R(root)} ${label} 스케일`;
      const steps = formula.map((v, i) => (formula[i + 1] ?? 12) - v);
      const pattern = steps.map((x) => (x === 1 ? '반' : '온')).join(' ');
      const halves = steps.flatMap((x, i) => (x === 1 && i < 6 ? [i + 1] : []));
      const wholes = steps.flatMap((x, i) => (x === 2 && i < 6 ? [i + 1] : []));
      const notes = midiOf(root, formula);
      const other = mode === 'major' ? 'minor' : 'major';
      const rel = mode === 'major' ? `${R(relativeMinor(root))} 마이너` : `${R(root + 3)} 메이저`;
      return {
        mark: `${R(root)} ${mode}`,
        desc: pattern,
        notes,
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${j(name, '은')} 어떤 음으로 이루어질까요?`,
          `${pattern} 간격으로 일곱 음을 쌓습니다.`,
          `${j(spelled.join(JOIN), '을')} 건반에서 확인하세요.`,
          '으뜸음부터 차례로 들어보세요.',
          `정리: ${name} = ${spelled.join(JOIN)}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${name}의 3번째 음은?`,
            spelled[2]!,
            [spelled[1]!, spelled[3]!, scale(R(root), other)[2]!, spelled[4]!],
            `${pattern} 간격에 따라 3번째 음은 ${spelled[2]}입니다.`,
          );
          q.pitchSet(`${name}의 음을 모두 고르세요.`, notes, `${name} = ${spelled.join(JOIN)}`);
          const h = halves[0]!;
          const w = wholes[1] ?? wholes[0]!;
          q.ox(
            `${name}에서 ${h}번째와 ${h + 1}번째 음 사이는 반음이다.`,
            `${name}에서 ${w}번째와 ${w + 1}번째 음 사이는 반음이다.`,
            `간격은 ${pattern}입니다. 반음은 ${steps
              .flatMap((x, i) =>
                x === 1 ? [i === 6 ? '7번째와 다음 옥타브 으뜸음' : `${i + 1}–${i + 2}번째`] : [],
              )
              .join(', ')} 사이에 있습니다.`,
          );
          q.bass(
            `${name}의 으뜸음(첫 음)을 고르세요.`,
            root,
            `${name}의 으뜸음은 ${R(root)}입니다.`,
          );
          q.choice(
            `${name}과 같은 음을 쓰는 ${mode === 'major' ? '단조' : '장조'}는?`,
            rel,
            mode === 'major'
              ? [`${R(root)} 마이너`, `${R(root + 4)} 마이너`, `${R(root + 2)} 마이너`]
              : [`${R(root)} 메이저`, `${R(root + 5)} 메이저`, `${R(root + 7)} 메이저`],
            `나란한조는 조표가 같아 같은 음을 씁니다: ${R(root)} ${mode === 'major' ? '메이저' : '마이너'} ↔ ${rel}.`,
          );
        },
      };
    }

    case 'chord': {
      const { root, quality } = t;
      const formula = CHORD_FORMULAS[quality];
      const S = spellChord(R(root), quality);
      const name = chordName(root, quality);
      const others = CHORD_QUALITIES.filter(
        (x) => x !== quality && CHORD_FORMULAS[x].length === formula.length,
      );
      const altThird = spellChord(
        R(root),
        quality === 'Major' || quality === 'aug' || quality === 'Maj7' || quality === '7'
          ? 'Minor'
          : 'Major',
      )[1]!;
      return {
        mark: name,
        desc: `반음 공식 ${formula.join(JOIN)}`,
        notes: chord(root, quality).midi,
        playback: 'chord',
        visual: 'piano',
        captions: [
          `${name} 코드의 구성음은 무엇일까요?`,
          `근음 ${R(root)}에 ${formula.join(JOIN)}반음 공식을 적용합니다.`,
          `${j(S.join(JOIN), '을')} 건반에서 확인하세요.`,
          `${formula.length === 3 ? '세' : '네'} 음을 함께 울려 코드의 소리를 들어보세요.`,
          `정리: ${name} = ${S.join(JOIN)}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.fromEngine(
            generateQuestion({ kind: 'chord-tones', root, quality }, seedOf(`${name}-tones`)),
            [`${R(root)} ${quality}`, name],
          );
          q.pitchSet(
            `건반에서 ${name}의 구성음을 모두 고르세요.`,
            chord(root, quality).midi,
            `${name} = ${S.join(JOIN)}`,
          );
          q.ox(
            `${name}의 3음은 ${j(S[1], '이다')}.`,
            `${name}의 3음은 ${j(altThird, '이다')}.`,
            `${name}의 3음은 ${S[1]}입니다 (근음에서 반음 ${formula[1]}개).`,
          );
          q.choice(
            `${QUALITY_KO[quality]}(${quality}) 코드의 반음 공식은?`,
            formula.join(', '),
            others.map((x) => CHORD_FORMULAS[x].join(', ')),
            `${j(quality, '은')} 근음에서 ${formula.join(', ')}반음입니다.`,
          );
          q.bass(
            `${name} 1전위의 최저음을 고르세요.`,
            pitchClassOf(S[1]!),
            `1전위는 3음 ${j(S[1], '이')} 맨 아래에 옵니다.`,
          );
        },
      };
    }

    case 'inversion': {
      const { root, quality, inversion } = t;
      const size = CHORD_FORMULAS[quality].length;
      if (inversion >= size) throw new RangeError(`${quality}의 전위는 0~${size - 1}입니다`);
      const S = spellChord(R(root), quality);
      const voiced = [...S.slice(inversion), ...S.slice(0, inversion)];
      const form = FORMS[inversion]!;
      const top = voiced[voiced.length - 1]!;
      const name = `${R(root)} ${quality} ${form}`;
      const v = chord(root, quality, inversion);
      return {
        mark: `${R(root)} ${quality}${inversion ? ` / ${voiced[0]}` : ''}`,
        desc: `최저음 ${voiced[0]} · 맨 위 ${top}`,
        notes: v.midi,
        playback: 'chord',
        visual: 'piano',
        captions: [
          `${name}의 맨 아래 음은 무엇일까요?`,
          inversion === 0
            ? '기본형은 근음이 맨 아래에 옵니다.'
            : `전위는 아래 음을 한 옥타브 올려 ${j(TONE_NAMES[inversion], '이')} 맨 아래에 오게 합니다.`,
          `아래부터 ${voiced.join(JOIN)}, 맨 위 음은 ${top}입니다.`,
          `${size === 3 ? '세' : '네'} 음을 함께 울려 들어보세요.`,
          `정리: ${name} = 아래부터 ${voiced.join(JOIN)}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.fromEngine(
            generateQuestion(
              { kind: 'inversion-bass', root, quality, inversion },
              seedOf(`${name}-bass`),
            ),
          );
          q.bass(
            `${name}의 최저음을 고르세요.`,
            pitchClassOf(voiced[0]!),
            `${j(form, '은')} ${TONE_NAMES[inversion]} ${j(voiced[0], '이')} 맨 아래입니다.`,
          );
          q.ox(
            `${name}의 맨 위 음은 ${j(top, '이다')}.`,
            `${name}의 맨 위 음은 ${j(voiced[0], '이다')}.`,
            `아래부터 ${voiced.join(JOIN)}이므로 맨 위는 ${top}입니다.`,
          );
          q.pitchSet(
            `${R(root)} ${quality}의 구성음을 모두 고르세요.`,
            v.midi,
            `전위해도 구성음은 ${S.join(JOIN)}로 같습니다.`,
          );
          q.choice(
            `최저음이 ${voiced[0]}인 ${R(root)} ${quality}는?`,
            form,
            FORMS.filter((x) => x !== form),
            `${j(voiced[0], '은')} ${TONE_NAMES[inversion]}이므로 ${form}입니다.`,
          );
        },
      };
    }

    case 'circle': {
      const { root, dir } = t;
      const label = dir === 1 ? '상행' : '하행';
      const seq = [0, 1, 2].map((j) => mod12(root + j * dir * 7));
      return {
        mark: `${F(root)} → ${F(seq[1]!)}`,
        desc: `완전5도 ${dir === 1 ? '위' : '아래'}로 이동하는 조성의 지도`,
        notes: seq.map((pc) => 60 + pc),
        playback: 'arpeggio',
        visual: 'circle',
        captions: [
          `${F(root)}에서 완전5도 ${label}하면 어느 조성으로 이동할까요?`,
          `완전5도 ${j(label, '은')} ${dir === 1 ? '+7' : '−7'}반음 이동입니다.`,
          `${seq.map(F).join(' → ')} 순서로 5도권을 따라가 보세요.`,
          '세 근음의 움직임을 들어보세요.',
          `정리: ${seq.map(F).join(' → ')}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.fromEngine(
            generateQuestion({ kind: 'circle-step', root, dir }, seedOf(`${root}-${dir}-step`)),
          );
          q.choice(
            `${F(root)}에서 완전5도 ${j(label, '을')} 두 번 하면?`,
            F(seq[2]!),
            [F(seq[1]!), F(root - dir * 7), F(root + 2), F(root + dir * 21)],
            `${seq.map(F).join(' → ')} 순서이므로 ${F(seq[2]!)}입니다.`,
          );
          q.ox(
            `5도권 ${j(label, '은')} ${dir === 1 ? '+7' : '−7'}반음 이동이다.`,
            `5도권 ${j(label, '은')} ${dir === 1 ? '+4' : '−4'}반음 이동이다.`,
            `완전5도는 반음 7개입니다. ${j(label, '은')} ${dir === 1 ? '+7' : '−7'}반음입니다.`,
          );
          q.bass(
            `${F(root)}에서 완전5도 ${label}한 조의 으뜸음을 고르세요.`,
            seq[1]!,
            `${F(root)} → ${F(seq[1]!)}입니다.`,
          );
          q.pitchSet(
            `${seq.map(F).join(' → ')} 세 음을 모두 고르세요.`,
            seq.map((pc) => 60 + pc),
            `5도권 ${label} 세 근음입니다.`,
          );
        },
      };
    }

    case 'keysig': {
      const { root } = t;
      const sig = keySignature(root);
      const sym = sig.kind === 'flat' ? '♭' : '♯';
      const spelled = scale(F(root), 'major');
      const accPcs = sig.accidentals.map(pitchClassOf);
      const notes = accPcs.length ? accPcs.map((pc) => 60 + pc) : [60 + mod12(root)];
      const count = (n: number) => (n === 0 ? '조표 없음' : `${sym} ${n}개`);
      return {
        mark: `${F(root)}: ${count(sig.count)}`,
        desc: sig.count ? `조표 ${sig.accidentals.join(' ')}` : '조표 없음',
        notes,
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${F(root)} 메이저 음계에는 조표가 몇 개 붙을까요?`,
          '조표는 5도권을 따라 하나씩 늘어납니다: 샵은 F♯ C♯ G♯…, 플랫은 B♭ E♭ A♭… 순서입니다.',
          sig.count
            ? `${F(root)} 메이저의 조표는 ${sig.accidentals.join(JOIN)} (${sig.count}개)입니다.`
            : `${F(root)} 메이저는 조표가 없습니다.`,
          '조표 음을 차례로 들어보세요.',
          `정리: ${F(root)} 메이저 = ${count(sig.count)}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${F(root)} 메이저의 조표는?`,
            count(sig.count),
            [0, 1, 2, 3, 4, 5, 6].filter((n) => n !== sig.count).map(count),
            `${F(root)} 메이저 = ${count(sig.count)}${sig.count ? ` (${sig.accidentals.join(' ')})` : ''}.`,
          );
          q.pitchSet(
            `${F(root)} 메이저의 조표 음을 모두 고르세요.`,
            notes,
            sig.count
              ? `조표는 ${sig.accidentals.join(JOIN)}입니다.`
              : '조표가 없어 으뜸음만 고릅니다.',
          );
          q.ox(
            sig.kind === 'flat' ? '플랫 조표는 B♭부터 붙는다.' : '샵 조표는 F♯부터 붙는다.',
            sig.kind === 'flat' ? '플랫 조표는 E♭부터 붙는다.' : '샵 조표는 C♯부터 붙는다.',
            '샵은 F♯ C♯ G♯ D♯ A♯ E♯, 플랫은 B♭ E♭ A♭ D♭ G♭ C♭ 순서로 붙습니다.',
          );
          q.choice(
            `${F(root)} 메이저 음계의 4번째 음은?`,
            spelled[3]!,
            [spelled[2]!, spelled[4]!, spelled[5]!, R(pitchClassOf(spelled[3]!) + 1)],
            `${F(root)} 메이저 = ${spelled.join(JOIN)}`,
          );
          q.bass(
            sig.count
              ? `${F(root)} 메이저의 마지막 조표 음을 고르세요.`
              : `${F(root)} 메이저의 으뜸음을 고르세요.`,
            sig.count ? accPcs[accPcs.length - 1]! : root,
            sig.count
              ? `마지막 조표는 ${sig.accidentals[sig.accidentals.length - 1]}입니다.`
              : `으뜸음은 ${F(root)}입니다.`,
          );
        },
      };
    }

    case 'relative': {
      const { root } = t;
      const rel = relativeMinor(root);
      const scaleNotes = midiOf(rel, SCALE_FORMULAS.minor);
      return {
        mark: `${R(root)} ↔ ${R(rel)}m`,
        desc: '조표가 같은 장조와 단조',
        notes: [60 + mod12(root), 60 + mod12(rel)],
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${R(root)} 메이저와 조표가 같은 단조는 무엇일까요?`,
          '메이저 으뜸음에서 단3도(반음 3개) 내려가면 나란한 단조의 으뜸음입니다.',
          `${R(root)} 메이저와 ${R(rel)} 마이너는 같은 음을 씁니다.`,
          '두 으뜸음을 들어보세요.',
          `정리: ${R(root)} 메이저 ↔ ${R(rel)} 마이너. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${R(root)} 메이저의 나란한조는?`,
            `${R(rel)} 마이너`,
            [`${R(root)} 마이너`, `${R(root + 4)} 마이너`, `${R(root + 2)} 마이너`],
            `${R(root)}에서 단3도 아래 ${j(R(rel), '이')} 나란한 단조의 으뜸음입니다.`,
          );
          q.bass(
            `${R(root)} 메이저의 나란한 단조 으뜸음을 고르세요.`,
            rel,
            `${R(rel)} 마이너입니다.`,
          );
          q.ox(
            '나란한조는 조표가 같다.',
            '나란한조는 으뜸음이 같다.',
            '나란한조는 조표가 같고 으뜸음이 다릅니다. 으뜸음이 같은 것은 같은으뜸음조입니다.',
          );
          q.choice(
            `${R(rel)} 마이너의 나란한 장조는?`,
            `${R(root)} 메이저`,
            [`${R(rel)} 메이저`, `${R(rel + 5)} 메이저`, `${R(rel + 7)} 메이저`],
            `단조 으뜸음에서 단3도 위 ${j(R(root), '이')} 나란한 장조입니다.`,
          );
          q.pitchSet(
            `${R(rel)} 내추럴 마이너 음계의 음을 모두 고르세요.`,
            scaleNotes,
            `${R(root)} 메이저와 같은 일곱 음입니다.`,
          );
        },
      };
    }

    case 'diatonic': {
      const { root } = t;
      const cs = [1, 2, 3, 4, 5, 6, 7].map((d) => diatonicChord(root, d));
      const names = cs.map((c) => chordSymbol(c.root, c.quality));
      const ii = cs[1]!;
      const v = cs[4]!;
      return {
        mark: `${R(root)}: I ii iii IV V vi vii°`,
        desc: '메이저 조의 일곱 3화음',
        notes: cs.map((c) => 60 + mod12(c.root)),
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${R(root)} 메이저 음계의 각 음 위에 3화음을 쌓으면 어떤 코드가 될까요?`,
          '음계 음만 써서 한 칸씩 건너 쌓으면 메이저·마이너·디미니쉬가 정해진 순서로 나옵니다.',
          cs.map((c, i) => `${c.numeral} ${names[i]}`).join(JOIN),
          '일곱 근음을 차례로 들어보세요.',
          '정리: I·IV·V는 메이저, ii·iii·vi는 마이너, vii°는 디미니쉬. 이제 퀴즈로 확인해요.',
        ],
        questions: (q) => {
          q.choice(
            `${R(root)} 메이저의 ii 코드는?`,
            names[1]!,
            [chordSymbol(ii.root, 'Major'), names[2]!, names[3]!, names[5]!],
            `ii는 2번째 음 ${R(ii.root)} 위의 마이너 코드 ${names[1]}입니다.`,
          );
          q.pitchSet(
            `${R(root)} 메이저의 V 코드(${names[4]}) 구성음을 모두 고르세요.`,
            chord(v.root, v.quality).midi,
            `${names[4]} = ${spellChord(R(v.root), v.quality).join(JOIN)}`,
          );
          q.ox(
            '메이저 조의 vi 코드는 마이너다.',
            '메이저 조의 IV 코드는 마이너다.',
            'I·IV·V는 메이저, ii·iii·vi는 마이너입니다.',
          );
          q.choice(
            '메이저 조에서 디미니쉬 코드는?',
            'vii°',
            ['ii', 'iii', 'vi', 'IV'],
            '7번째 음 위 코드만 디미니쉬입니다.',
          );
          q.bass(
            `${R(root)} 메이저의 IV 코드 근음을 고르세요.`,
            cs[3]!.root,
            `IV는 4번째 음 ${R(cs[3]!.root)}입니다.`,
          );
        },
      };
    }

    case 'voicelead': {
      const { root } = t;
      const r = 60 + mod12(root);
      const I = [r, r + 4, r + 7];
      const IV = [r, r + 5, r + 9];
      return {
        mark: 'I → IV',
        desc: '공통음은 두고 가까운 음으로',
        notes: IV,
        steps: [[r], I, I, IV, IV],
        playback: 'chord',
        visual: 'piano',
        captions: [
          `${R(root)} 코드에서 ${R(root + 5)} 코드로 갈 때 손을 얼마나 움직여야 할까요?`,
          `두 코드에 함께 있는 음 ${j(R(root), '은')} 그대로 둡니다.`,
          `${R(root)} 코드 ${[root, root + 4, root + 7].map(R).join(JOIN)}에서 시작합니다.`,
          `${R(root + 4)} → ${R(root + 5)}, ${R(root + 7)} → ${R(root + 9)}로 가장 가깝게 움직입니다.`,
          '정리: 공통음은 남기고 나머지는 가까운 음으로. 이제 퀴즈로 확인해요.',
        ],
        questions: (q) => {
          q.choice(
            `${R(root)} → ${R(root + 5)} 코드의 공통음은?`,
            R(root),
            [R(root + 4), R(root + 7), R(root + 9), R(root + 5)],
            `${R(root)} 코드와 ${R(root + 5)} 코드에 모두 있는 음은 ${R(root)}입니다.`,
          );
          q.bass(
            `${R(root + 5)} 코드를 ${j(R(root), '이')} 맨 아래에 오도록 칠 때 최저음을 고르세요.`,
            root,
            `공통음 ${j(R(root), '을')} 맨 아래에 둡니다 (2전위).`,
          );
          q.ox(
            '보이스 리딩은 공통음을 그대로 둔다.',
            '보이스 리딩은 모든 음을 같은 방향으로 크게 옮긴다.',
            '공통음은 두고 나머지 음은 가장 가까운 음으로 움직입니다.',
          );
          q.pitchSet(
            `${R(root + 5)} 메이저 코드의 구성음을 모두 고르세요.`,
            IV,
            `${R(root + 5)} = ${spellChord(R(root + 5), 'Major').join(JOIN)}`,
          );
          q.choice(
            `${R(root + 4)}에서 가장 가깝게 움직여 ${R(root + 5)} 코드에 들어가는 음은?`,
            R(root + 5),
            [R(root + 2), R(root + 7), R(root + 9), R(root + 11)],
            `${R(root + 4)} → ${j(R(root + 5), '은')} 반음 하나입니다.`,
          );
        },
      };
    }

    case 'guidetones': {
      const { root, quality } = t;
      const f = CHORD_FORMULAS[quality];
      const S = spellChord(R(root), quality);
      const v = chord(root, quality).midi;
      const guide = [v[1]!, v[3]!];
      const name = chordName(root, quality);
      const otherSeventh = spellChord(R(root), quality === 'Maj7' ? '7' : 'Maj7')[3]!;
      const gap = f[3]! - f[1]!;
      return {
        mark: `3음 ${S[1]} · 7음 ${S[3]}`,
        desc: `${name}의 가이드 톤`,
        notes: guide,
        playback: 'chord',
        visual: 'piano',
        captions: [
          `${name}에서 코드의 성격을 정하는 음은 무엇일까요?`,
          '3음은 메이저·마이너를, 7음은 7th 코드의 종류를 정합니다.',
          `${name}의 3음은 ${S[1]}, 7음은 ${S[3]}입니다.`,
          '두 음만 함께 울려도 코드의 색이 들립니다.',
          `정리: 가이드 톤 = 3음 ${S[1]} + 7음 ${S[3]}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${name}의 7음은?`,
            S[3]!,
            [S[0]!, S[2]!, otherSeventh, S[1]!],
            `${name}의 7음은 근음에서 반음 ${f[3]}개 위 ${S[3]}입니다.`,
          );
          q.pitchSet(
            `${name}의 3음과 7음을 고르세요.`,
            guide,
            `가이드 톤은 ${j(S[1], '와')} ${S[3]}입니다.`,
          );
          q.ox(
            `${name}의 3음은 ${j(S[1], '이다')}.`,
            `${name}의 3음은 ${j(S[2], '이다')}.`,
            `${name} = ${S.join(JOIN)}. 3음은 ${S[1]}입니다.`,
          );
          q.choice(
            `${name}의 3음과 7음 사이는 몇 반음?`,
            `${gap}반음`,
            [gap - 2, gap - 1, gap + 1, gap + 2].filter((x) => x > 0).map((x) => `${x}반음`),
            `${f[3]} − ${f[1]} = ${gap}반음입니다.`,
          );
          q.bass(`${name}의 3음을 고르세요.`, pitchClassOf(S[1]!), `3음은 ${S[1]}입니다.`);
        },
      };
    }

    case 'function': {
      const { root, degree } = t;
      const c = diatonicChord(root, degree);
      const sym = chordSymbol(c.root, c.quality);
      const S = spellChord(R(c.root), c.quality);
      const fn = { 1: '토닉', 4: '서브도미넌트', 5: '도미넌트' }[degree];
      const role = {
        1: [
          '조성의 중심, 가장 안정된 코드는 무엇일까요?',
          '으뜸음 위에 쌓은 I 코드를 토닉이라고 합니다.',
          '돌아와 쉬는 느낌을 들어보세요.',
        ],
        4: [
          '토닉에서 떠나는 느낌을 주는 코드는 무엇일까요?',
          '4번째 음 위에 쌓은 IV 코드를 서브도미넌트라고 합니다.',
          '토닉에서 한 걸음 벗어나는 느낌을 들어보세요.',
        ],
        5: [
          '토닉으로 돌아가고 싶게 만드는 코드는 무엇일까요?',
          '5번째 음 위에 쌓은 V 코드를 도미넌트라고 합니다.',
          '토닉으로 끌리는 긴장을 들어보세요.',
        ],
      }[degree];
      const ox = {
        1: ['토닉은 가장 안정된 기능이다.', '토닉은 가장 불안정한 기능이다.'],
        4: ['서브도미넌트는 IV 코드다.', '서브도미넌트는 V 코드다.'],
        5: ['도미넌트는 토닉으로 해결하려는 성질이 있다.', '도미넌트는 IV 코드다.'],
      }[degree];
      const why = {
        1: '토닉(I)은 조성의 중심이라 가장 안정된 기능입니다.',
        4: 'IV 코드가 서브도미넌트, V 코드가 도미넌트입니다.',
        5: '도미넌트(V)는 토닉(I)으로 돌아가려는 긴장을 만듭니다. IV 코드는 서브도미넌트입니다.',
      }[degree];
      const fnChords = [1, 2, 4, 5, 6]
        .map((d) => diatonicChord(root, d))
        .map((x) => chordSymbol(x.root, x.quality));
      return {
        mark: `${c.numeral} = ${sym}`,
        desc: `${R(root)} 메이저의 ${fn}`,
        notes: chord(c.root, c.quality).midi,
        playback: 'chord',
        visual: 'piano',
        captions: [
          role[0]!,
          role[1]!,
          `${R(root)} 메이저의 ${j(fn, '은')} ${sym} (${S.join(JOIN)})입니다.`,
          role[2]!,
          `정리: ${fn} = ${c.numeral} = ${sym}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${R(root)} 메이저의 ${fn} 코드는?`,
            sym,
            fnChords,
            `${j(fn, '은')} ${c.numeral}, ${R(root)} 메이저에서는 ${sym}입니다.`,
          );
          q.pitchSet(
            `${sym} 코드의 구성음을 모두 고르세요.`,
            chord(c.root, c.quality).midi,
            `${sym} = ${S.join(JOIN)}`,
          );
          q.ox(ox[0]!, ox[1]!, why);
          q.choice(
            `${j(fn, '을')} 로마 숫자로 쓰면?`,
            c.numeral,
            ['I', 'ii', 'IV', 'V', 'vi'],
            `${fn} = ${c.numeral}`,
          );
          q.bass(`${sym}의 근음을 고르세요.`, c.root, `${sym}의 근음은 ${R(c.root)}입니다.`);
        },
      };
    }

    case 'progression': {
      const { root, degrees } = t;
      const cs = degrees.map((d) => diatonicChord(root, d));
      const names = cs.map((c) => chordSymbol(c.root, c.quality));
      const numerals = cs.map((c) => c.numeral);
      const fifthsDown = cs.every((c, i) => i === 0 || mod12(c.root - cs[i - 1]!.root) === 5);
      const pen = cs[cs.length - 2]!;
      const penName = names[names.length - 2]!;
      const V = diatonicChord(root, 5);
      const IV = diatonicChord(root, 4);
      const order = names.join(' → ');
      const vName = chordSymbol(V.root, V.quality);
      const ivName = chordSymbol(IV.root, IV.quality);
      return {
        mark: numerals.join('–'),
        desc: order,
        notes: cs.map((c) => 60 + mod12(c.root)),
        playback: 'arpeggio',
        visual: 'piano',
        captions: [
          `${numerals.join('–')} 진행은 어떤 코드로 이루어질까요?`,
          fifthsDown
            ? '근음이 완전5도씩 내려가며 토닉에 도착합니다.'
            : '각 로마 숫자는 메이저 음계 위의 3화음입니다.',
          `${R(root)} 메이저에서는 ${order}입니다.`,
          '근음의 움직임을 차례로 들어보세요.',
          `정리: ${numerals.join('–')} = ${order}. 이제 퀴즈로 확인해요.`,
        ],
        questions: (q) => {
          q.choice(
            `${R(root)} 메이저에서 ${numerals[0]} 코드는?`,
            names[0]!,
            [1, 2, 3, 4, 5, 6]
              .map((d) => diatonicChord(root, d))
              .map((x) => chordSymbol(x.root, x.quality)),
            `${j(numerals[0], '은')} ${R(root)} 메이저의 ${degrees[0]}번째 음 위 코드 ${names[0]}입니다.`,
          );
          q.choice(
            `${R(root)} 메이저 ${numerals.join('–')}의 코드 순서는?`,
            order,
            [
              [...names].reverse().join(' → '),
              names.map((_, i) => names[(i + 1) % names.length]).join(' → '),
              names.map((n) => (n === vName ? ivName : n)).join(' → '),
              [names[names.length - 1]!, ...names.slice(0, -1)].join(' → '),
            ],
            `${numerals.join('–')} = ${order}`,
          );
          q.ox(
            `${R(root)} 메이저의 V 코드는 ${j(chordSymbol(V.root, V.quality), '이다')}.`,
            `${R(root)} 메이저의 V 코드는 ${j(chordSymbol(IV.root, IV.quality), '이다')}.`,
            `V는 5번째 음 ${R(V.root)} 위의 메이저 코드입니다.`,
          );
          q.pitchSet(
            `${penName} 코드의 구성음을 모두 고르세요.`,
            chord(pen.root, pen.quality).midi,
            `${penName} = ${spellChord(R(pen.root), pen.quality).join(JOIN)}`,
          );
          q.bass(
            `진행의 첫 코드 ${names[0]}의 근음을 고르세요.`,
            cs[0]!.root,
            `${names[0]}의 근음은 ${R(cs[0]!.root)}입니다.`,
          );
        },
      };
    }
  }
}

/** 주제의 표시 정보 (목록 카드). */
export function describeTopic(t: Topic): { mark: string; desc: string } {
  const f = facts(t);
  return { mark: f.mark, desc: f.desc };
}

export const playbackOf = (t: Topic): Playback => facts(t).playback;
export const visualOf = (t: Topic): 'piano' | 'circle' =>
  t.kind === 'circle' ? 'circle' : 'piano';

/** Learn 실습 화면으로 넘길 대상: 5도권 또는 코드(근음·종류·전위). */
export type PracticeTarget =
  | { mode: 'circle'; root: number; dir: 1 | -1 }
  | { mode: 'chord'; root: number; quality: ChordQuality; inversion: number };

export function practiceOf(t: Topic): PracticeTarget {
  const major = (root: number): PracticeTarget => ({
    mode: 'chord',
    root: mod12(root),
    quality: 'Major',
    inversion: 0,
  });
  switch (t.kind) {
    case 'circle':
      return { mode: 'circle', root: t.root, dir: t.dir };
    case 'keysig':
    case 'relative':
      return { mode: 'circle', root: t.root, dir: 1 };
    case 'chord':
    case 'guidetones':
      return { mode: 'chord', root: t.root, quality: t.quality, inversion: 0 };
    case 'inversion':
      return { mode: 'chord', root: t.root, quality: t.quality, inversion: t.inversion };
    case 'scale':
      return {
        mode: 'chord',
        root: t.root,
        quality: t.mode === 'major' ? 'Major' : 'Minor',
        inversion: 0,
      };
    case 'function':
    case 'progression': {
      const c = diatonicChord(t.root, t.kind === 'function' ? t.degree : t.degrees[0]!);
      return { mode: 'chord', root: c.root, quality: c.quality, inversion: 0 };
    }
    case 'voicelead':
      return { mode: 'chord', root: mod12(t.root + 5), quality: 'Major', inversion: 2 };
    case 'naturals':
      return major(0);
    case 'interval':
    case 'diatonic':
      return major(t.root);
  }
}

/** 구간 음표 기준값: 질문 1음, 원리 2음, 이후 전체 (보이스 리딩은 따로 정함). */
export function expectedNotesV2(t: Topic, stepIndex: number): number[] {
  const f = facts(t);
  if (f.steps) return [...f.steps[stepIndex]!];
  const n = stepIndex === 0 ? 1 : stepIndex === 1 ? 2 : f.notes.length;
  return f.notes.slice(0, n);
}

/** 장면 큰 글자: 지금까지 나온 음의 이름. */
export function sceneLabel(t: Topic, notes: readonly number[]): string {
  if (t.kind === 'circle') return notes.map((m) => F(m)).join(' → ');
  if (t.kind === 'chord' || t.kind === 'inversion') {
    const S = spellChord(R(t.root), t.quality);
    const inv = t.kind === 'inversion' ? t.inversion : 0;
    const voiced = [...S.slice(inv), ...S.slice(0, inv)];
    return voiced.slice(0, notes.length).join(JOIN);
  }
  if (t.kind === 'scale') return scale(R(t.root), t.mode).slice(0, notes.length).join(JOIN);
  if (t.kind === 'progression' || t.kind === 'diatonic') {
    const degrees = t.kind === 'progression' ? t.degrees : [1, 2, 3, 4, 5, 6, 7];
    const names = degrees.map((d) => {
      const c = diatonicChord(t.root, d);
      return chordSymbol(c.root, c.quality);
    });
    return names.slice(0, notes.length).join(t.kind === 'progression' ? ' → ' : JOIN);
  }
  return notes.map((m) => R(m)).join(JOIN);
}

/** 규칙 기반 v2 초안: 5구간 대본·음표·문제 5개. 같은 입력이면 같은 초안이다. */
export function generateV2(input: DraftInputV2): DraftV2 {
  const f = facts(input.topic);
  const q = new Q(rng(seedOf(input.id)));
  f.questions(q);
  return draftV2Schema.parse({
    schemaVersion: 2,
    id: input.id,
    title: input.title,
    chapter: input.chapter,
    topic: input.topic,
    duration: 45,
    steps: STEP_KINDS.map((kind, i) => ({
      start: STEP_TIMES[i]!,
      end: STEP_TIMES[i + 1]!,
      kind,
      caption: f.captions[i]!,
      notes: expectedNotesV2(input.topic, i),
    })),
    questions: q.list,
    status: 'draft',
  });
}

export interface V2Error {
  path: string;
  message: string;
}
export type V2Result = { ok: true; lesson: LessonV2 } | { ok: false; errors: V2Error[] };

/** v2 배포본을 계약 → 구간 음표 공식 순으로 검증한다. */
export function validateV2(snapshot: unknown): V2Result {
  const parsed = lessonV2Schema.safeParse(snapshot);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((e) => ({ path: e.path.join('.'), message: e.message })),
    };
  }
  const lesson = parsed.data;
  const errors: V2Error[] = [];
  let expected: number[][];
  try {
    expected = lesson.steps.map((_, i) => expectedNotesV2(lesson.topic, i));
  } catch (e) {
    return { ok: false, errors: [{ path: 'topic', message: (e as Error).message }] };
  }
  lesson.steps.forEach((s, i) => {
    if (JSON.stringify(s.notes) !== JSON.stringify(expected[i])) {
      errors.push({
        path: `steps.${i}.notes`,
        message: `${i + 1}번째 구간 음표가 공식과 다릅니다 (기대: ${expected[i]!.join(',')})`,
      });
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, lesson };
}

export function publishV2(draft: DraftV2, version: number): LessonV2 {
  const r = validateV2({ ...draft, version, status: 'published' });
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
  return r.lesson;
}

/** 서버 채점용 문제 (questions 테이블 한 행). */
export interface PublishedQuestionV2 {
  sortOrder: number;
  key: string;
  type: Question['type'];
  prompt: string;
  options: string[];
  answerSpec: AnswerSpec;
  explanation: string;
  ruleVersion: number;
}

export function answerSpecOf(q: Question): AnswerSpec {
  switch (q.type) {
    case 'choice':
      return { type: 'choice', answer: q.answer };
    case 'ox':
      return { type: 'ox', answer: q.answer };
    case 'pitch-set':
      return { type: 'pitch-set', pitchClasses: [...q.answer] };
    case 'bass':
      return { type: 'bass', pitchClass: q.answer };
  }
}

export function questionsOfV2(lesson: LessonV2): PublishedQuestionV2[] {
  return lesson.questions.map((q, i) => ({
    sortOrder: i,
    key: q.id,
    type: q.type,
    prompt: q.prompt,
    options: toPublicQuestion(q).options,
    answerSpec: answerSpecOf(q),
    explanation: q.explanation,
    ruleVersion: QUIZ_RULE_VERSION,
  }));
}
