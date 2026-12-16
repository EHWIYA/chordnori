import { ApiError } from '@chordnori/api-client';
import type { AdminLessonDetail, DraftInput, ReviewChecks } from '@chordnori/api-client';
import { CHAPTER_TITLES, CHORD_TYPES, STEP_KINDS, STEP_TIMES } from '@chordnori/content-schema';
import type { LessonDraft } from '@chordnori/content-schema';
import { ROOT_NAMES } from '@chordnori/music-engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, bootAuth, useAuth } from './api.js';
import { CHECKS, NO_CHECKS, isDirty, shortSum, status } from './editor.js';

const errorText = (e: unknown) => {
  if (e instanceof ApiError) {
    const fields = e.fieldErrors?.map((f) => `${f.path}: ${f.message}`).join(' · ');
    return fields ? `${e.message} (${fields})` : e.message;
  }
  return e instanceof Error ? e.message : '실패했습니다';
};

export function App() {
  const { ready, session } = useAuth();
  useEffect(() => {
    void bootAuth();
  }, []);

  if (!ready) return <p className="center muted">불러오는 중…</p>;
  if (!session) return <Login />;
  if (session.user.role !== 'admin') {
    return (
      <main className="center">
        <h1>권한이 없습니다</h1>
        <p className="muted">관리자 계정으로 로그인하세요.</p>
        <button type="button" className="btn" onClick={() => void api.logout()}>
          로그아웃
        </button>
      </main>
    );
  }
  return <Workspace email={session.user.email} />;
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(email, password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      setPassword('');
    }
  };
  return (
    <main className="center">
      <form className="panel narrow" onSubmit={(e) => void submit(e)} aria-labelledby="login-title">
        <p className="eyebrow">CHORDNORI STUDIO</p>
        <h1 id="login-title">관리자 로그인</h1>
        <Field label="이메일">
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="비밀번호">
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          로그인
        </button>
      </form>
    </main>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

function Workspace({ email }: { email: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['admin', 'list'], queryFn: () => api.admin.list() });
  return (
    <div className="layout">
      <aside className="side" aria-label="강의 목록">
        <div className="brand">
          chordnori<em>.</em> studio
        </div>
        <button
          type="button"
          className={`item new${selected === null ? ' active' : ''}`}
          onClick={() => setSelected(null)}
        >
          + 새 강의
        </button>
        {list.isError && <p className="error">{errorText(list.error)}</p>}
        <ul className="lessonlist">
          {list.data?.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className={`item${selected === l.id ? ' active' : ''}`}
                aria-current={selected === l.id ? 'true' : undefined}
                onClick={() => setSelected(l.id)}
              >
                <b>{l.title}</b>
                <small>
                  {CHAPTER_TITLES[l.chapter]} ·{' '}
                  {l.latestVersion ? `v${l.latestVersion} 배포` : '미배포'}
                  {l.reviewed ? ' · 검수 완료' : ''}
                </small>
              </button>
            </li>
          ))}
        </ul>
        <div className="account">
          <small>{email}</small>
          <button type="button" className="link" onClick={() => void api.logout()}>
            로그아웃
          </button>
        </div>
      </aside>
      <main className="main">
        {selected ? <Editor key={selected} id={selected} /> : <NewLesson onCreated={setSelected} />}
      </main>
    </div>
  );
}

const EMPTY_INPUT: DraftInput = {
  id: '',
  title: '',
  chapter: 1,
  root: 0,
  type: 'Major',
  visual: 'piano',
  dir: 1,
};

function InputFields({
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
      <Field label="시각화">
        <select
          value={value.visual}
          onChange={(e) => set('visual', e.target.value as DraftInput['visual'])}
        >
          <option value="piano">건반 (코드)</option>
          <option value="circle">5도권</option>
        </select>
      </Field>
      <Field label="근음">
        <select value={value.root} onChange={(e) => set('root', Number(e.target.value))}>
          {ROOT_NAMES.map((n, i) => (
            <option key={n} value={i}>
              {n}
            </option>
          ))}
        </select>
      </Field>
      {value.visual === 'piano' ? (
        <Field label="코드 유형">
          <select
            value={value.type}
            onChange={(e) => set('type', e.target.value as DraftInput['type'])}
          >
            {CHORD_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
      ) : (
        <Field label="방향">
          <select
            value={value.dir}
            onChange={(e) => set('dir', Number(e.target.value) as DraftInput['dir'])}
          >
            <option value={1}>상행 (+7반음)</option>
            <option value={-1}>하행 (−7반음)</option>
          </select>
        </Field>
      )}
    </div>
  );
}

function NewLesson({ onCreated }: { onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [input, setInput] = useState<DraftInput>(EMPTY_INPUT);
  const create = useMutation({
    mutationFn: () => api.admin.create(input),
    onSuccess: (d) => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      onCreated(d.id);
    },
  });
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <p className="eyebrow">S01 · 생성</p>
      <h1>새 강의</h1>
      <p className="muted">
        입력값으로 45초 5구간 대본·음표·퀴즈 초안을 규칙에 따라 만듭니다. 초안은 배포 전까지
        공개되지 않습니다.
      </p>
      <InputFields value={input} onChange={setInput} />
      {create.isError && (
        <p className="error" role="alert">
          {errorText(create.error)}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={create.isPending}>
        초안 만들기
      </button>
    </form>
  );
}

function Editor({ id }: { id: string }) {
  const qc = useQueryClient();
  // 저장하면 리비전이 바뀌어 편집기를 새로 그리므로 안내 문구는 여기에 둔다
  const [message, setMessage] = useState<string | null>(null);
  const detail = useQuery({ queryKey: ['admin', 'lesson', id], queryFn: () => api.admin.get(id) });
  if (detail.isError) return <p className="error">{errorText(detail.error)}</p>;
  if (!detail.data) return <p className="muted">불러오는 중…</p>;
  return (
    <LoadedEditor
      key={detail.data.revision}
      detail={detail.data}
      message={message}
      setMessage={setMessage}
      onSaved={(d) => {
        qc.setQueryData(['admin', 'lesson', id], d);
        void qc.invalidateQueries({ queryKey: ['admin', 'list'] });
      }}
    />
  );
}

function LoadedEditor({
  detail,
  onSaved,
  message,
  setMessage,
}: {
  detail: AdminLessonDetail;
  onSaved: (d: AdminLessonDetail) => void;
  message: string | null;
  setMessage: (m: string | null) => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<LessonDraft>(detail.draft);
  const [checks, setChecks] = useState<ReviewChecks>(detail.review?.checks ?? NO_CHECKS);
  const dirty = isDirty(detail.draft, draft);
  const st = status(detail, dirty);
  const input: DraftInput = {
    id: draft.id,
    title: draft.title,
    chapter: draft.chapter,
    root: draft.root,
    type: draft.type,
    visual: draft.visual,
    dir: draft.dir,
  };

  const run = useMutation({
    mutationFn: async (action: 'save' | 'generate' | 'review' | 'publish') => {
      switch (action) {
        case 'save':
          return {
            detail: await api.admin.saveDraft(detail.id, detail.revision, draft),
            note: '초안을 저장했습니다. 검수를 다시 해 주세요.',
          };
        case 'generate':
          return {
            detail: await api.admin.generate(detail.id, detail.revision, input),
            note: '입력으로 초안을 다시 만들었습니다.',
          };
        case 'review':
          return {
            detail: await api.admin.review(detail.id, detail.revision, checks),
            note: '검수를 기록했습니다.',
          };
        case 'publish': {
          const r = await api.admin.publish(detail.id, detail.revision);
          return {
            detail: await api.admin.get(detail.id),
            note: `v${r.version}을 배포했습니다 (checksum ${shortSum(r.checksum)}).`,
          };
        }
      }
    },
    onSuccess: ({ detail: d, note }) => {
      onSaved(d);
      void qc.invalidateQueries({ queryKey: ['admin', 'list'] });
      setMessage(note);
    },
    onError: (e) => setMessage(errorText(e)),
  });

  const setStep = (i: number, caption: string) =>
    setDraft({ ...draft, steps: draft.steps.map((s, j) => (j === i ? { ...s, caption } : s)) });
  const setQuiz = (q: Partial<LessonDraft['quiz']>) =>
    setDraft({ ...draft, quiz: { ...draft.quiz, ...q } });

  return (
    <div className="editor">
      <header className="panel row between">
        <div>
          <p className="eyebrow">
            {detail.id} · 리비전 {detail.revision} ·{' '}
            {detail.latestVersion ? `최신 배포 v${detail.latestVersion}` : '미배포'}
          </p>
          <h1>{draft.title}</h1>
        </div>
        <ol className="flow" aria-label="진행 단계">
          <li className={st.next === 'edit' ? 'now' : 'done'}>1 수정·저장</li>
          <li className={st.next === 'review' ? 'now' : st.next === 'publish' ? 'done' : ''}>
            2 검수
          </li>
          <li className={st.next === 'publish' ? 'now' : ''}>3 배포</li>
        </ol>
      </header>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <section className="panel" aria-labelledby="gen-title">
        <h2 id="gen-title">입력 · 규칙 생성</h2>
        <InputFields value={input} idLocked onChange={(v) => setDraft({ ...draft, ...v })} />
        <button
          type="button"
          className="btn"
          disabled={run.isPending}
          onClick={() => run.mutate('generate')}
        >
          이 입력으로 초안 다시 만들기
        </button>
        <small className="muted"> 대본·음표·퀴즈를 덮어씁니다.</small>
      </section>

      <section className="panel" aria-labelledby="cap-title">
        <h2 id="cap-title">대본 5구간</h2>
        {draft.steps.map((s, i) => (
          <Field
            key={s.kind}
            label={`${STEP_TIMES[i]}~${STEP_TIMES[i + 1]}초 · ${STEP_KINDS[i]} (음표 ${s.notes.join(', ')})`}
          >
            <textarea
              rows={2}
              maxLength={500}
              value={s.caption}
              onChange={(e) => setStep(i, e.target.value)}
            />
          </Field>
        ))}
      </section>

      <section className="panel" aria-labelledby="quiz-title">
        <h2 id="quiz-title">퀴즈</h2>
        <Field label="문제">
          <input
            maxLength={300}
            value={draft.quiz.prompt}
            onChange={(e) => setQuiz({ prompt: e.target.value })}
          />
        </Field>
        <fieldset className="options">
          <legend>보기 (정답 하나 선택)</legend>
          {draft.quiz.options.map((o, i) => (
            <div key={i} className="option">
              <input
                type="radio"
                name="answer"
                aria-label={`${i + 1}번을 정답으로`}
                checked={draft.quiz.answer === i}
                onChange={() => setQuiz({ answer: i })}
              />
              <input
                aria-label={`보기 ${i + 1}`}
                maxLength={160}
                value={o}
                onChange={(e) =>
                  setQuiz({
                    options: draft.quiz.options.map((x, j) => (j === i ? e.target.value : x)),
                  })
                }
              />
            </div>
          ))}
        </fieldset>
        <Field label="해설">
          <textarea
            rows={2}
            maxLength={500}
            value={draft.quiz.explanation}
            onChange={(e) => setQuiz({ explanation: e.target.value })}
          />
        </Field>
        {!detail.validation.ok && (
          <ul className="error" aria-label="배포 계약 오류">
            {detail.validation.errors.map((e) => (
              <li key={e.path + e.message}>
                {e.path}: {e.message}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="btn primary"
          disabled={!dirty || run.isPending}
          onClick={() => run.mutate('save')}
        >
          초안 저장
        </button>
        {dirty && <small className="muted"> 저장하지 않은 수정이 있습니다.</small>}
      </section>

      <section className="panel" aria-labelledby="review-title">
        <h2 id="review-title">검수 (S02)</h2>
        <p className="muted">
          초안을 고치면 검수가 초기화됩니다. 4개 모두 확인해야 배포할 수 있습니다.
        </p>
        <div className="checks">
          {CHECKS.map((c) => (
            <label key={c.key} className="check">
              <input
                type="checkbox"
                checked={checks[c.key]}
                disabled={!st.canReview}
                onChange={(e) => setChecks({ ...checks, [c.key]: e.target.checked })}
              />
              <span>
                <b>{c.label}</b>
                <small>{c.hint}</small>
              </span>
            </label>
          ))}
        </div>
        <button
          type="button"
          className="btn"
          disabled={!st.canReview || run.isPending}
          onClick={() => run.mutate('review')}
        >
          검수 기록
        </button>
        {detail.review && (
          <small className="muted">
            {' '}
            리비전 {detail.review.revision} 검수됨 (
            {new Date(detail.review.reviewedAt).toLocaleString('ko-KR')})
          </small>
        )}
      </section>

      <section className="panel" aria-labelledby="pub-title">
        <h2 id="pub-title">배포 (S03)</h2>
        <p className="muted">
          배포하면 바꿀 수 없는 새 버전이 생기고, Learn은 최신 버전을 보여 줍니다. 이전 버전으로 한
          학습 기록은 그대로 남습니다.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!st.canPublish || run.isPending}
          onClick={() => run.mutate('publish')}
        >
          v{(detail.latestVersion ?? 0) + 1} 배포
        </button>
        {detail.versions.length > 0 && (
          <table className="versions">
            <caption>배포 이력</caption>
            <thead>
              <tr>
                <th scope="col">버전</th>
                <th scope="col">배포 시각</th>
                <th scope="col">checksum</th>
              </tr>
            </thead>
            <tbody>
              {detail.versions.map((v) => (
                <tr key={v.versionId}>
                  <td>v{v.version}</td>
                  <td>{new Date(v.publishedAt).toLocaleString('ko-KR')}</td>
                  <td>
                    <code title={v.checksum}>{shortSum(v.checksum)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
