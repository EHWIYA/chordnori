import { ApiError } from '@chordnori/api-client';
import type { AdminLessonDetail, DraftInput, ReviewChecks } from '@chordnori/api-client';
import { CHAPTER_TITLES, STEP_KINDS, STEP_TIMES } from '@chordnori/content-schema';
import type { DraftV2 } from '@chordnori/content-schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, bootAuth, useAuth } from './api.js';
import { CHECKS, NO_CHECKS, isDirty, shortSum, status } from './editor.js';
import { Field, InputFields, QuestionsEditor } from './fields.js';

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
  topic: { kind: 'chord', root: 0, quality: 'Major' },
};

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
        주제를 고르면 45초 5구간 대본·음표와 문제 5개(객관식·OX·구성음·최저음) 초안을 규칙에 따라
        만듭니다. 초안은 배포 전까지 공개되지 않습니다.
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
  const [draft, setDraft] = useState<DraftV2>(detail.draft);
  const [checks, setChecks] = useState<ReviewChecks>(detail.review?.checks ?? NO_CHECKS);
  const dirty = isDirty(detail.draft, draft);
  const st = status(detail, dirty);
  const input: DraftInput = {
    id: draft.id,
    title: draft.title,
    chapter: draft.chapter,
    topic: draft.topic,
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
        <small className="muted">
          {' '}
          대본·음표·문제를 덮어씁니다. 주제를 바꾸면 꼭 다시 만드세요.
        </small>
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
        <h2 id="quiz-title">문제 {draft.questions.length}개</h2>
        <QuestionsEditor draft={draft} onChange={setDraft} />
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
