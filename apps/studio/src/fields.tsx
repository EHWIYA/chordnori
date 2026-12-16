import type { DraftInput } from '@chordnori/api-client';
import { CHAPTER_TITLES, CHORD_TYPES } from '@chordnori/content-schema';
import type { DraftV2, Question, Topic, TopicKind } from '@chordnori/content-schema';
import { INTERVAL_NAMES, ROOT_NAMES } from '@chordnori/music-engine';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { SEVENTHS, TOPIC_KINDS, inversionsOf, parseDegrees, topicFor } from './editor.js';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

const num = (v: string) => Number(v);

/** 주제 매개변수 입력. 종류마다 필요한 칸만 보인다. */
function TopicFields({ topic, onChange }: { topic: Topic; onChange: (t: Topic) => void }) {
  const [degreesText, setDegreesText] = useState(
    topic.kind === 'progression' ? topic.degrees.join(', ') : '',
  );
  const patch = (p: Record<string, unknown>) => onChange({ ...topic, ...p } as Topic);
  return (
    <>
      <Field label="주제">
        <select
          value={topic.kind}
          onChange={(e) => {
            const next = topicFor(e.target.value as TopicKind, topic);
            if (next.kind === 'progression') setDegreesText(next.degrees.join(', '));
            onChange(next);
          }}
        >
          {TOPIC_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
      </Field>
      {'root' in topic && (
        <Field label={topic.kind === 'scale' || topic.kind === 'chord' ? '근음' : '기준음 (조)'}>
          <select value={topic.root} onChange={(e) => patch({ root: num(e.target.value) })}>
            {ROOT_NAMES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      )}
      {topic.kind === 'interval' && (
        <Field label="음정">
          <select
            value={topic.semitones}
            onChange={(e) => patch({ semitones: num(e.target.value) })}
          >
            {INTERVAL_NAMES.slice(1).map((n, i) => (
              <option key={n} value={i + 1}>
                {n} (반음 {i + 1})
              </option>
            ))}
          </select>
        </Field>
      )}
      {topic.kind === 'scale' && (
        <Field label="종류">
          <select value={topic.mode} onChange={(e) => patch({ mode: e.target.value })}>
            <option value="major">메이저</option>
            <option value="minor">내추럴 마이너</option>
          </select>
        </Field>
      )}
      {(topic.kind === 'chord' || topic.kind === 'inversion') && (
        <Field label="코드 유형">
          <select
            value={topic.quality}
            onChange={(e) =>
              patch(
                topic.kind === 'inversion'
                  ? { quality: e.target.value, inversion: Math.min(topic.inversion, 2) }
                  : { quality: e.target.value },
              )
            }
          >
            {CHORD_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
      )}
      {topic.kind === 'guidetones' && (
        <Field label="7th 코드">
          <select value={topic.quality} onChange={(e) => patch({ quality: e.target.value })}>
            {SEVENTHS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
      )}
      {topic.kind === 'inversion' && (
        <Field label="전위">
          <select
            value={topic.inversion}
            onChange={(e) => patch({ inversion: num(e.target.value) })}
          >
            {inversionsOf(topic.quality).map((i) => (
              <option key={i} value={i}>
                {i === 0 ? '기본형' : `${i}전위`}
              </option>
            ))}
          </select>
        </Field>
      )}
      {topic.kind === 'circle' && (
        <Field label="방향">
          <select value={topic.dir} onChange={(e) => patch({ dir: num(e.target.value) })}>
            <option value={1}>상행 (+7반음)</option>
            <option value={-1}>하행 (−7반음)</option>
          </select>
        </Field>
      )}
      {topic.kind === 'function' && (
        <Field label="기능">
          <select value={topic.degree} onChange={(e) => patch({ degree: num(e.target.value) })}>
            <option value={1}>토닉 (I)</option>
            <option value={4}>서브도미넌트 (IV)</option>
            <option value={5}>도미넌트 (V)</option>
          </select>
        </Field>
      )}
      {topic.kind === 'progression' && (
        <Field label="진행 도수" hint="1~7, 2~6개 (예: 2, 5, 1)">
          <input
            value={degreesText}
            aria-invalid={parseDegrees(degreesText) === null}
            onChange={(e) => {
              setDegreesText(e.target.value);
              const d = parseDegrees(e.target.value);
              if (d) patch({ degrees: d });
            }}
          />
        </Field>
      )}
    </>
  );
}

export function InputFields({
  value,
  onChange,
  idLocked,
}: {
  value: DraftInput;
  onChange: (v: DraftInput) => void;
  idLocked?: boolean;
}) {
  const set = <K extends keyof DraftInput>(k: K, v: DraftInput[K]) =>
    onChange({ ...value, [k]: v });
  return (
    <div className="fields">
      <Field label="콘텐츠 ID" hint="영문·숫자·_·- (배포 후 바꿀 수 없음)">
        <input
          required
          pattern="[A-Za-z0-9_\-]{1,100}"
          value={value.id}
          readOnly={idLocked}
          onChange={(e) => set('id', e.target.value)}
        />
      </Field>
      <Field label="제목">
        <input
          required
          maxLength={120}
          value={value.title}
          onChange={(e) => set('title', e.target.value)}
        />
      </Field>
      <Field label="챕터">
        <select value={value.chapter} onChange={(e) => set('chapter', Number(e.target.value))}>
          {CHAPTER_TITLES.map((t, i) => (
            <option key={t} value={i}>
              {i + 1}. {t}
            </option>
          ))}
        </select>
      </Field>
      <TopicFields topic={value.topic} onChange={(t) => set('topic', t)} />
    </div>
  );
}

const TYPE_LABEL: Record<Question['type'], string> = {
  choice: '객관식',
  ox: 'OX',
  'pitch-set': '구성음 고르기',
  bass: '최저음 고르기',
};

/** 12음 단추: 구성음(여러 개) 또는 최저음(하나)을 정답으로 고른다. */
function PitchPicker({
  value,
  multi,
  onChange,
  label,
}: {
  value: readonly number[];
  multi: boolean;
  onChange: (pcs: number[]) => void;
  label: string;
}) {
  return (
    <div className="pcs" role="group" aria-label={label}>
      {ROOT_NAMES.map((n, pc) => {
        const on = value.includes(pc);
        return (
          <button
            key={n}
            type="button"
            className={`pc${on ? ' on' : ''}`}
            aria-pressed={on}
            onClick={() =>
              onChange(
                multi
                  ? on
                    ? value.filter((x) => x !== pc)
                    : [...value, pc].sort((a, b) => a - b)
                  : [pc],
              )
            }
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

/** 문제 편집: 문제·해설 문구와 정답. 형식은 규칙 생성이 정하고, 바꾸려면 초안을 다시 만든다. */
export function QuestionsEditor({
  draft,
  onChange,
}: {
  draft: DraftV2;
  onChange: (d: DraftV2) => void;
}) {
  const set = (i: number, q: Question) =>
    onChange({ ...draft, questions: draft.questions.map((x, j) => (j === i ? q : x)) });
  return (
    <>
      {draft.questions.map((q, i) => (
        <fieldset key={q.id} className="question">
          <legend>
            {i + 1}. {TYPE_LABEL[q.type]}
          </legend>
          <Field label="문제">
            <input
              maxLength={300}
              value={q.prompt}
              onChange={(e) => set(i, { ...q, prompt: e.target.value })}
            />
          </Field>
          {q.type === 'choice' && (
            <div className="options">
              <span className="muted">보기 (정답 하나 선택)</span>
              {q.options.map((o, k) => (
                <div key={k} className="option">
                  <input
                    type="radio"
                    name={`answer-${q.id}`}
                    aria-label={`${i + 1}번 문제: ${k + 1}번을 정답으로`}
                    checked={q.answer === k}
                    onChange={() => set(i, { ...q, answer: k })}
                  />
                  <input
                    aria-label={`${i + 1}번 문제 보기 ${k + 1}`}
                    maxLength={160}
                    value={o}
                    onChange={(e) =>
                      set(i, {
                        ...q,
                        options: q.options.map((x, j) => (j === k ? e.target.value : x)),
                      })
                    }
                  />
                </div>
              ))}
            </div>
          )}
          {q.type === 'ox' && (
            <div className="options" role="radiogroup" aria-label={`${i + 1}번 문제 정답`}>
              {[true, false].map((v) => (
                <label key={String(v)} className="option">
                  <input
                    type="radio"
                    name={`answer-${q.id}`}
                    checked={q.answer === v}
                    onChange={() => set(i, { ...q, answer: v })}
                  />
                  {v ? '맞다 (O)' : '아니다 (X)'}
                </label>
              ))}
            </div>
          )}
          {q.type === 'pitch-set' && (
            <PitchPicker
              multi
              value={q.answer}
              label={`${i + 1}번 문제 정답 음`}
              onChange={(pcs) => set(i, { ...q, answer: pcs })}
            />
          )}
          {q.type === 'bass' && (
            <PitchPicker
              multi={false}
              value={[q.answer]}
              label={`${i + 1}번 문제 정답 음`}
              onChange={(pcs) => set(i, { ...q, answer: pcs[0]! })}
            />
          )}
          <Field label="해설">
            <textarea
              rows={2}
              maxLength={500}
              value={q.explanation}
              onChange={(e) => set(i, { ...q, explanation: e.target.value })}
            />
          </Field>
        </fieldset>
      ))}
    </>
  );
}
