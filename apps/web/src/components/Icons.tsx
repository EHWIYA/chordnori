import type { Page } from '../state.js';

const paths: Record<Page, React.ReactNode> = {
  home: <path d="M3 10l9-7 9 7v10h-6v-6H9v6H3z" />,
  shorts: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="4" />
      <path d="m10 8 6 4-6 4z" />
    </>
  ),
  practice: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M9 5v14M15 5v14M7 5v8h4V5m2 0v8h4V5" />
    </>
  ),
  review: (
    <>
      <path d="M3 12a9 9 0 1 1 3 7M3 12V5m0 7h7" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  me: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
};

export function NavIcon({ page }: { page: Page }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      {paths[page]}
    </svg>
  );
}
