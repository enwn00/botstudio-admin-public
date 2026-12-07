'use client';

// 공개 판 비교 창 — 왼쪽은 판 목록(새 판부터, 운영 표시), 오른쪽은 고른 판 → 지금 초안의 차이(노드 더함 · 뺌 · 바뀜과 칸별 전후, 연결 더함 · 뺌).
// 이전 판은 [이 판을 초안으로 되돌리기] → 확인 → 초안만 바뀐다. 운영 버전은 그대로라 다시 공개해야 고객에게 나간다.
import { useEffect, useRef } from 'react';
import './versions.css';
import type { GraphDiff, NodeChange } from '@/lib/graphDiff';
import { emit, flowById, useStudio } from '@/lib/store';
import { eulreul, euro } from '@/lib/josa';
import { VS, closeVersions, currentDiff, currentNameChange, currentSame, pickVersion, restoreVersion } from '@/lib/versions';

function NodeList({ title, tone, rows, fields }: { title: string; tone: 'ok' | 'err' | 'warn'; rows: NodeChange[]; fields?: boolean }) {
  if (!rows.length) return null;
  return (
    <section className="vd-sec">
      <h3><span className={`tag-${tone}`}>{title} {rows.length}</span></h3>
      <ul className="vd-list">
        {rows.map((n) => (
          <li key={n.id}>
            <b>{n.title}</b> <small>{n.type}</small>
            {fields && n.fields.length > 0 && (
              <table className="out vd-fields"><tbody>
                {n.fields.map((c) => <tr key={c.key}><th scope="row">{c.key}</th><td className="vd-before">{c.before}</td><td aria-hidden="true">→</td><td className="vd-after">{c.after}</td></tr>)}
              </tbody></table>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DiffView({ d, base, same }: { d: GraphDiff; base: string; same: boolean }) {
  if (same) return <p className="help">{base}과 지금 초안이 같습니다.</p>;
  if (d.same) return <p className="help">노드 · 연결은 {base}과 같습니다.</p>;
  return (
    <>
      <div className="diff">
        <div><b>{d.added.length}</b>더한 노드</div>
        <div><b>{d.changed.length}</b>바뀐 노드</div>
        <div><b>{d.removed.length}</b>뺀 노드 · 연결 +{d.edgesAdded.length} −{d.edgesRemoved.length}</div>
      </div>
      <NodeList title="더함" tone="ok" rows={d.added} />
      <NodeList title="뺌" tone="err" rows={d.removed} />
      <NodeList title="바뀜" tone="warn" rows={d.changed} fields />
      {(d.edgesAdded.length > 0 || d.edgesRemoved.length > 0) && (
        <section className="vd-sec">
          <h3>연결</h3>
          <ul className="vd-list">
            {d.edgesAdded.map((e) => <li key={`+${e.id}`}><span className="tag-ok">더함</span> {e.text}</li>)}
            {d.edgesRemoved.map((e) => <li key={`-${e.id}`}><span className="tag-err">뺌</span> {e.text}</li>)}
          </ul>
        </section>
      )}
    </>
  );
}

export default function VersionModal() {
  useStudio();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!VS.open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); closeVersions(); } };
    document.addEventListener('keydown', onKey, true);
    box.current?.querySelector<HTMLElement>('button')?.focus();
    return () => document.removeEventListener('keydown', onKey, true);
  }, [VS.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = VS.open ? flowById(VS.flowId) : undefined;
  if (!VS.open || !f) return null;
  const d = currentDiff();
  const nc = currentNameChange();
  const same = currentSame();
  const picked = VS.list.find((v) => v.ver === VS.ver);
  const base = picked ? `v${picked.ver}${picked.live ? '(운영)' : ''}` : f.live ? `v${f.live.ver}(운영)` : '';
  const confirming = VS.confirm !== null;
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) closeVersions(); }}>
      <div ref={box} className="modal wide" role="dialog" aria-modal="true" aria-labelledby="vd-title">
        <div className="modal-h">
          <div id="vd-title"><h2>「{f.name}」 공개 판</h2><p>고른 판과 지금 초안을 노드 · 연결 · 설정 단위로 견줍니다. 이전 판을 초안으로 되돌릴 수 있습니다(운영 버전은 그대로).</p></div>
          <button className="x" aria-label="닫기" onClick={closeVersions}>×</button>
        </div>
        <div className="modal-b vd-body">
          <nav className="vd-vers" aria-label="공개 판 목록">
            {VS.loading && <p className="help">불러오는 중…</p>}
            {!VS.loading && !VS.list.length && <p className="help">아직 공개한 판이 없습니다.</p>}
            {VS.list.map((v) => (
              <button key={v.ver} type="button" className={'vd-ver' + (VS.ver === v.ver ? ' on' : '')} aria-pressed={VS.ver === v.ver} disabled={!v.hasGraph}
                title={v.hasGraph ? undefined : '판을 남기기 전에 공개해 내용이 없습니다'} onClick={() => void pickVersion(v.ver)}>
                <b>v{v.ver}</b>{v.live && <span className="chip ok">운영</span>} <small>{v.at}</small>
                {v.memo && <span className="vd-memo">{v.memo}</span>}
              </button>
            ))}
          </nav>
          <div className="vd-main">
            {VS.error && <p className="tag-err" role="alert">{VS.error}</p>}
            {f.dirty && <p className="notice warn">저장하지 않은 고침도 초안으로 함께 견줍니다.</p>}
            {VS.ver === null ? <p className="help">아직 운영 판이 없어 견줄 것이 없습니다.</p>
              : d ? <><h3 className="vd-head">{base} → 지금 초안</h3><DiffView d={d} base={base} same={!!same} /></>
                : !VS.error && <p className="help">판을 불러오는 중…</p>}
            {nc && (
              <section className="vd-sec">
                <h3><span className="tag-warn">시나리오 설정</span></h3>
                <table className="out vd-fields"><tbody>
                  {'unknown' in nc
                    ? <tr><th scope="row">고객용 이름</th><td className="vd-before">(이 판의 값은 알 수 없음)</td><td aria-hidden="true">→</td><td className="vd-after">{nc.unknown}</td></tr>
                    : <tr><th scope="row">고객용 이름</th><td className="vd-before">{nc.before}</td><td aria-hidden="true">→</td><td className="vd-after">{nc.after}</td></tr>}
                </tbody></table>
              </section>
            )}
          </div>
        </div>
        <div className="modal-f">
          {confirming ? (
            <div className="vd-confirm" role="alertdialog" aria-labelledby="vd-confirm-text">
              <p id="vd-confirm-text">v{VS.confirm}{eulreul(VS.confirm!)} 초안으로 되돌릴까요? 지금 초안{f.dirty ? '과 저장하지 않은 고침' : ''}은 사라집니다. 운영 버전은 그대로이고, 다시 공개해야 고객에게 나갑니다.</p>
              <button className="btn ghost" disabled={VS.busy} onClick={() => { VS.confirm = null; emit(); }}>취소</button>
              <button className="btn danger" disabled={VS.busy} aria-busy={VS.busy} onClick={() => void restoreVersion(VS.confirm!)}>{VS.busy ? '되돌리는 중…' : `v${VS.confirm}${euro(VS.confirm!)} 되돌리기`}</button>
            </div>
          ) : (
            <>
              <button className="btn ghost" onClick={closeVersions}>닫기</button>
              <button className="btn" disabled={!picked || !picked.hasGraph || !d || !!same} title={same ? '지금 초안과 같아 되돌릴 것이 없습니다' : undefined}
                onClick={() => { if (picked) { VS.confirm = picked.ver; emit(); } }}>{picked ? `v${picked.ver}${eulreul(picked.ver)} 초안으로 되돌리기` : '판을 고르세요'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
