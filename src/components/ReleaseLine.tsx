'use client';

// 지금 고객에게 나가는 릴리스가 대화 실행 서비스에 반영됐는지 — 고객에게 나가는 내용을 바꾸는 화면(대시보드 · 테스트 · 배포 · 스킨)에 둔다.
import { redeliverRelease } from '@/lib/actions';
import { RELEASES, S } from '@/lib/store';
import { Icon } from './icons';

export function ReleaseLine() {
  const r = RELEASES[S.botId];
  if (!r) return null;
  if (r.number === null) return <p className="help">아직 릴리스가 없습니다. 시나리오를 공개하면 만들어집니다.</p>;
  if (!r.pending) return <p className="rowline"><span className="chip ok">릴리스 {r.number}</span><span className="help">대화 실행 서비스에 반영됨 · {r.deliveredAt}</span></p>;
  return (
    <div className="notice warn">
      <Icon name="alert" />
      <span style={{ display: 'grid', gap: 6 }}>
        <span><b>릴리스 {r.number} — 대화 실행 서비스에 아직 반영되지 않았습니다</b>({r.pending}건 대기). 저장은 되었고, 실행 서비스가 받으면 반영됩니다.</span>
        {r.error && <span>{r.error}</span>}
        <span><button className="btn xs" onClick={() => void redeliverRelease()}>다시 보내기</button></span>
      </span>
    </div>
  );
}
