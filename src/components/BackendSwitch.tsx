'use client';

// 「API 서버: PHP / Java」 — 레거시 이관 구성에서만 화면 왼쪽 아래에 뜬다(lib/backend.ts).
// 고르면 쿠키 lm_backend 를 쓰고 새로 고친다. 옆에는 마지막 응답을 낸 판(X-Served-By)을 보여 준다 —
// 아직 Java 로 옮기지 않은 경로는 Java 를 골라도 PHP 가 답하므로, 고른 판과 응답한 판이 다를 수 있다.
import { useSyncExternalStore } from 'react';
import { BACKENDS, LEGACY_SWITCH, backendCookie, backendFromCookie, onServedBy, servedBy, type Backend } from '@/lib/backend';

const noSubscribe = () => () => {};

export default function BackendSwitch() {
  if (!LEGACY_SWITCH) return null;
  return <Switch />;
}

function Switch() {
  const served = useSyncExternalStore(onServedBy, servedBy, () => null);
  // 쿠키는 브라우저에서만 읽는다(서버 그림은 비워 둔다). 바꿀 때는 새로 고치므로 따로 구독하지 않는다
  const chosen = useSyncExternalStore(noSubscribe, () => backendFromCookie(document.cookie), () => null);
  const pick = (b: Backend) => {
    if (b === chosen) return;
    document.cookie = backendCookie(b);
    location.reload();
  };
  const name = (b: Backend | null) => BACKENDS.find((x) => x.id === b)?.label ?? '—';
  return (
    <div className="bksw" role="group" aria-label="API 서버 고르기(레거시 이관 구성)">
      <span className="bksw-k">API 서버</span>
      <span className="seg">
        {BACKENDS.map((b) => (
          <button key={b.id} type="button" aria-pressed={chosen === b.id} onClick={() => pick(b.id)} title={`${b.label} 판으로 바꾸고 새로 고칩니다`}>{b.label}</button>
        ))}
      </span>
      <span className={'bksw-served' + (chosen && served && chosen !== served ? ' diff' : '')} role="status" title="마지막 응답의 X-Served-By — 아직 옮기지 않은 경로는 PHP 가 답합니다">
        응답 <b>{name(served)}</b>
      </span>
    </div>
  );
}
