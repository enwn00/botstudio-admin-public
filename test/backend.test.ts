// 레거시 이관 구성의 「API 서버: PHP / Java」(lib/backend.ts · components/BackendSwitch.tsx).
// 평소 운영 · 데모에서는 보이지 않고(환경 값 없음), NEXT_PUBLIC_LEGACY_SWITCH=1 일 때만 켜지는지를 지킨다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const file = pathToFileURL(path.resolve(import.meta.dirname, '..', 'src', 'lib', 'backend.ts')).href;
/** 환경 값을 바꿔 가며 모듈을 새로 읽는다(주소 뒤 ?… 가 다르면 Node 가 다시 읽는다) */
async function load(env: string | undefined, tag: string) {
  const before = process.env.NEXT_PUBLIC_LEGACY_SWITCH;
  if (env === undefined) delete process.env.NEXT_PUBLIC_LEGACY_SWITCH; else process.env.NEXT_PUBLIC_LEGACY_SWITCH = env;
  try { return (await import(`${file}?${tag}`)) as typeof import('@/lib/backend'); }
  finally { if (before === undefined) delete process.env.NEXT_PUBLIC_LEGACY_SWITCH; else process.env.NEXT_PUBLIC_LEGACY_SWITCH = before; }
}
const res = (v: string | null) => ({ headers: { get: (n: string) => (n === 'X-Served-By' ? v : null) } });

test('환경 값이 없거나 켜는 값이 아니면 숨기고, 응답 판도 기록하지 않는다', async () => {
  for (const [env, tag] of [[undefined, 'none'], ['', 'empty'], ['0', 'zero'], ['false', 'false']] as const) {
    const m = await load(env, tag);
    assert.equal(m.LEGACY_SWITCH, false, `env=${String(env)}`);
    m.noteServedBy(res('java'));
    assert.equal(m.servedBy(), null);
  }
});

test('NEXT_PUBLIC_LEGACY_SWITCH=1 이면 보이고, 응답마다 X-Served-By 를 기록한다', async () => {
  const m = await load('1', 'on');
  assert.equal(m.LEGACY_SWITCH, true);
  let calls = 0;
  const off = m.onServedBy(() => { calls++; });
  m.noteServedBy(res('java'));
  assert.equal(m.servedBy(), 'java');
  m.noteServedBy(res('java')); // 같은 판이면 다시 알리지 않는다
  m.noteServedBy(res('nginx')); // 모르는 값은 버린다
  m.noteServedBy(res(null));
  assert.equal(m.servedBy(), 'java');
  m.noteServedBy(res('PHP'));
  assert.equal(m.servedBy(), 'php');
  assert.equal(calls, 2);
  off();
  for (const v of ['true', 'on', ' 1 ']) assert.equal(m.legacySwitchOn(v), true, v);
});

test('쿠키 lm_backend 를 읽고 쓴다 — php · java 말고는 고르지 않은 것으로 본다', async () => {
  const m = await load('1', 'cookie');
  assert.equal(m.backendFromCookie('a=1; lm_backend=java; XSRF-TOKEN=x'), 'java');
  assert.equal(m.backendFromCookie('lm_backend=php'), 'php');
  assert.equal(m.backendFromCookie('lm_backend=go'), null);
  assert.equal(m.backendFromCookie('other_lm_backend=java'), null);
  assert.equal(m.backendFromCookie(''), null);
  assert.equal(m.backendCookie('java'), 'lm_backend=java; Path=/; Max-Age=31536000; SameSite=Lax');
});
