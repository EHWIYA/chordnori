import { ApiError } from '@chordnori/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, useAuth } from '../api.js';
import { useUi } from '../state.js';

/** 로그인·가입 (회원은 서버가 학습 기록 기준). 게스트 기록은 계정으로 옮기지 않는다 (후속). */
export function AuthCard() {
  const session = useAuth((s) => s.session);
  const notify = useUi((s) => s.notify);
  const qc = useQueryClient();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = (message: string) => {
    setPassword('');
    setError(null);
    void qc.invalidateQueries({ queryKey: ['learn'] });
    notify(message);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await api.login(email, password);
      else await api.register(email, password);
      done(mode === 'login' ? '로그인했습니다.' : '가입하고 로그인했습니다.');
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors : undefined;
      setError(
        fields?.length
          ? fields.map((f) => f.message).join(' · ')
          : err instanceof Error
            ? err.message
            : '실패했습니다',
      );
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await api.logout();
    } finally {
      setBusy(false);
      done('로그아웃했습니다.');
    }
  };

  if (session) {
    return (
      <div className="card">
        <h2>회원 학습</h2>
        <p className="muted">
          <b>{session.user.email}</b> 계정으로 학습 중입니다. 채점과 기록은 서버에 저장됩니다.
        </p>
        <button
          type="button"
          className="btn outlined"
          style={{ marginTop: 15 }}
          onClick={() => void logout()}
          disabled={busy}
        >
          로그아웃
        </button>
      </div>
    );
  }

  return (
    <form className="card authform" onSubmit={(e) => void submit(e)} aria-labelledby="auth-title">
      <h2 id="auth-title">{mode === 'login' ? '로그인' : '회원가입'}</h2>
      <p className="muted">
        로그인하면 기록이 계정에 저장됩니다. 지금의 게스트 기록은 이 브라우저에 그대로 남습니다.
      </p>
      <label>
        이메일
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        비밀번호
        <input
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          required
          minLength={8}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && (
        <p className="formerror" role="alert">
          {error}
        </p>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="btn primary" disabled={busy}>
          {mode === 'login' ? '로그인' : '가입하기'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? '처음이신가요? 회원가입' : '이미 계정이 있어요'}
        </button>
      </div>
    </form>
  );
}
