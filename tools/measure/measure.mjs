// 7단계 측정 (명세 9장 QA 목표): API 지연(p50·p95)과 Lighthouse 점수를 이 기계에서 잰다.
//
// 사용 (저장소 루트, 빌드 뒤 · pnpm db:up 필요):
//   node tools/measure/measure.mjs            로컬 API·웹을 띄워 측정 (e2e DB를 비우고 30강을 넣는다)
//   node tools/measure/measure.mjs --remote <https://chordnori-api.vercel.app>   운영 API 읽기 전용 GET만 측정
// 결과: docs/qa/measurements/<날짜>-<기계>.json 에 저장하고 표로 출력한다.
// 측정값은 이 기계·이 순간의 값이다. 다른 기계나 운영과 섞어 쓰지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, hostname, totalmem } from 'node:os';
import { join } from 'node:path';
import { API as LOCAL_API, ROOT, WEB, shell, startServers } from '../lib/servers.mjs';

const LIGHTHOUSE = 'lighthouse@13.8.0';
const args = process.argv.slice(2);
const remote = args[0] === '--remote' ? args[1] : null;
const API = remote ?? LOCAL_API;

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const round = (x) => Math.round(x * 10) / 10;

async function time(fn) {
  const t = performance.now();
  await fn();
  return performance.now() - t;
}

/** 같은 요청을 n번, 동시 c개로 보내 지연 분포를 잰다. 첫 요청(콜드)은 따로 적는다. */
async function latency(name, make, n, c) {
  const first = await time(make);
  const xs = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: c }, async () => {
      while (next < n) {
        next++;
        xs.push(await time(make));
      }
    }),
  );
  return {
    name,
    n,
    concurrency: c,
    firstMs: round(first),
    p50Ms: round(pct(xs, 50)),
    p95Ms: round(pct(xs, 95)),
    maxMs: round(Math.max(...xs)),
  };
}

async function ok(r) {
  if (!r.ok) throw new Error(`${r.url} → ${r.status}`);
  return r.json();
}

async function measureApi(base) {
  const v1 = `${base}/api/v1`;
  const out = [];
  out.push(await latency('GET /health', () => fetch(`${base}/health`).then(ok), 100, 4));
  if (remote) return out; // 운영은 배포된 버전에 따라 경로가 다르므로 /health만 잰다
  out.push(await latency('GET /chapters', () => fetch(`${v1}/chapters`).then(ok), 100, 4));
  out.push(
    await latency(
      'GET /lessons/c-major/versions/1',
      () => fetch(`${v1}/lessons/c-major/versions/1`).then(ok),
      100,
      4,
    ),
  );
  if (!remote) {
    // 쓰기 경로는 로컬에서만 잰다 (운영에 가짜 기록을 남기지 않는다)
    const qs = await fetch(`${v1}/lessons/c-major/versions/1/questions`).then(ok);
    const body = JSON.stringify({ questionId: qs[0].id, answer: { type: 'choice', index: 0 } });
    const headers = { 'content-type': 'application/json' };
    out.push(
      await latency(
        'POST /guest/grade',
        () => fetch(`${v1}/guest/grade`, { method: 'POST', headers, body }).then(ok),
        200,
        8,
      ),
    );
    const s = await fetch(`${v1}/auth/register`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: `measure-${Date.now()}@example.test`,
        password: 'measure-pass-1234',
      }),
    }).then(ok);
    const auth = { ...headers, authorization: `Bearer ${s.accessToken}` };
    out.push(
      await latency(
        'POST /attempts (한 명이 1개씩)',
        () =>
          fetch(`${v1}/attempts`, {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({
              clientAttemptId: crypto.randomUUID(),
              questionId: qs[0].id,
              answer: { type: 'choice', index: 0 },
            }),
          }).then(ok),
        50,
        1,
      ),
    );
    out.push(
      await latency(
        'POST /attempts (한 명이 동시 8개)',
        () =>
          fetch(`${v1}/attempts`, {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({
              clientAttemptId: crypto.randomUUID(),
              questionId: qs[0].id,
              answer: { type: 'choice', index: 0 },
            }),
          }).then(ok),
        200,
        8,
      ),
    );
  }
  return out;
}

function lighthouse(url, preset) {
  const chrome = process.env.CHROME_PATH;
  const flags = [
    'dlx',
    LIGHTHOUSE,
    url,
    '--output=json',
    '--quiet',
    '--only-categories=performance,accessibility,best-practices,seo',
    '--chrome-flags=--headless=new --no-sandbox',
    ...(preset === 'desktop' ? ['--preset=desktop'] : []),
    ...(chrome ? [`--chrome-path=${chrome}`] : []),
  ];
  const json = JSON.parse(
    execFileSync('pnpm', flags, { shell, maxBuffer: 64 * 1024 * 1024, cwd: ROOT }).toString(),
  );
  const a = json.audits;
  return {
    url: url.replace(WEB, ''),
    preset,
    scores: Object.fromEntries(
      Object.entries(json.categories).map(([k, v]) => [k, Math.round(v.score * 100)]),
    ),
    lcpMs: Math.round(a['largest-contentful-paint'].numericValue),
    tbtMs: Math.round(a['total-blocking-time'].numericValue),
    cls: round(a['cumulative-layout-shift'].numericValue * 1000) / 1000,
    transferKb: Math.round(a['total-byte-weight'].numericValue / 1024),
    shifts: (a['layout-shifts']?.details?.items ?? []).slice(0, 5).map((x) => ({
      score: round(x.score * 1000) / 1000,
      node: x.node?.selector ?? x.node?.snippet ?? '',
    })),
    // 90점 미만 항목 (고칠 거리)
    below90: Object.values(json.categories)
      .flatMap((c) => c.auditRefs.filter((r) => r.weight > 0).map((r) => a[r.id]))
      .filter((x) => x && x.score !== null && x.score < 0.9)
      .map((x) =>
        `${x.id}: ${x.displayValue ?? ''} (${Math.round(x.score * 100)})`.replace(' :', ':'),
      ),
  };
}

let stop = () => {};
try {
  if (!remote) stop = await startServers();

  const api = await measureApi(API);
  const pages = remote
    ? []
    : ['/', '/#/shorts/c-major'].flatMap((p) =>
        ['mobile', 'desktop'].map((preset) => lighthouse(WEB + p, preset)),
      );
  const result = {
    measuredAt: new Date().toISOString(),
    machine: {
      host: hostname(),
      cpu: cpus()[0]?.model,
      cores: cpus().length,
      memGb: Math.round(totalmem() / 2 ** 30),
      node: process.version,
    },
    target: remote ? 'remote' : 'local',
    api,
    lighthouse: pages,
    tool: remote ? null : LIGHTHOUSE,
  };
  const dir = join(ROOT, 'docs/qa/measurements');
  mkdirSync(dir, { recursive: true });
  const file = join(
    dir,
    `${result.measuredAt.slice(0, 10)}-${remote ? 'remote' : hostname().toLowerCase()}.json`,
  );
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  console.table(api);
  if (pages.length)
    console.table(
      pages.map((p) => ({
        url: p.url,
        preset: p.preset,
        ...p.scores,
        lcpMs: p.lcpMs,
        tbtMs: p.tbtMs,
        kb: p.transferKb,
      })),
    );
  console.log(`저장: ${file}`);
} finally {
  stop();
}
