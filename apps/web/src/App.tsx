import { chordNoteNames } from '@chordnori/music-engine';

async function playC() {
  const Tone = await import('tone');
  await Tone.start();
  new Tone.PolySynth().toDestination().triggerAttackRelease(['C4', 'E4', 'G4'], '8n');
}

export function App() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-bold">Chordnori Learn</h1>
      <p className="mt-2">C 코드 구성음: {chordNoteNames('C').join(' ')}</p>
      <button className="mt-4 rounded border px-3 py-1" onClick={() => void playC()}>
        소리 테스트
      </button>
    </main>
  );
}
