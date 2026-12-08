import { SCHEMA_VERSION } from '@chordnori/content-schema';

export function App() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-bold">Chordnori Studio</h1>
      <p className="mt-2">콘텐츠 스키마 버전: {SCHEMA_VERSION}</p>
    </main>
  );
}
