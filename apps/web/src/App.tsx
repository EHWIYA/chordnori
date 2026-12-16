import { useEffect } from 'react';
import { bootAuth, useAuth } from './api.js';
import { NavIcon } from './components/Icons.js';
import { useCatalog } from './content/lessons.js';
import { QuizDialog } from './components/QuizDialog.js';
import { Home } from './pages/Home.js';
import { Me } from './pages/Me.js';
import { Practice } from './pages/Practice.js';
import { Review } from './pages/Review.js';
import { Shorts } from './pages/Shorts.js';
import { go, useRoute, useUi } from './state.js';
import type { Page } from './state.js';

const NAV: [Page, string][] = [
  ['home', '홈'],
  ['shorts', '숏츠'],
  ['practice', '실습'],
  ['review', '복습'],
  ['me', '마이페이지'],
];

export function App() {
  const { page, param } = useRoute();
  const toast = useUi((s) => s.toast);
  const title = NAV.find(([p]) => p === page)![1];
  const { ready, session } = useAuth();
  const catalog = useCatalog();
  useEffect(() => {
    void bootAuth();
  }, []);

  return (
    <div className="layout">
      <a className="skip" href="#main">
        본문으로 건너뛰기
      </a>
      <aside className="side">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            ♫
          </span>
          chordnori<em>.</em>
        </div>
        <div className="eyebrow sidelabel">Learn / 학습 공간</div>
        <nav aria-label="주 메뉴">
          {NAV.map(([p, label]) => (
            <button
              key={p}
              type="button"
              className={`navbtn${page === p ? ' active' : ''}`}
              aria-current={page === p ? 'page' : undefined}
              onClick={() => go(p)}
            >
              <NavIcon page={p} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebottom">
          <b>하루 한 코드, 한 걸음.</b>
          <br />
          나만의 음악 학습 공간
        </div>
      </aside>
      <main className="main" id="main" tabIndex={-1}>
        <header className="top">
          <span className="desktopcrumb">
            Chordnori Learn / <b>{title}</b>
          </span>
          <span className="mobilebrand">
            <span className="mark" aria-hidden="true">
              ♫
            </span>
            chordnori.
          </span>
          <span className="tag">{session ? '● 회원 학습' : '● 게스트 학습'}</span>
        </header>
        {!ready || catalog.isPending ? (
          <div className="empty" aria-busy="true">
            강의를 불러오는 중…
          </div>
        ) : catalog.isError ? (
          <div className="empty" role="alert">
            서버에 연결할 수 없습니다.
            <br />
            <button
              type="button"
              className="btn primary"
              style={{ marginTop: 14 }}
              onClick={() => void catalog.refetch()}
            >
              다시 시도
            </button>
          </div>
        ) : (
          <>
            {page === 'home' && <Home />}
            {page === 'shorts' && <Shorts id={param} />}
            {page === 'practice' && <Practice />}
            {page === 'review' && <Review />}
            {page === 'me' && <Me />}
          </>
        )}
      </main>
      <QuizDialog />
      <div className="toast" role="status" aria-live="polite" hidden={!toast}>
        {toast}
      </div>
    </div>
  );
}
