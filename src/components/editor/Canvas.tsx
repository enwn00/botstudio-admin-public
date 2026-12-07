'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { addNode, fitView, markDirty, pushUndo, select, setCanvasEl, toWorld, zoomAt } from '@/lib/actions';
import { TYPES, portTone, portsOf } from '@/lib/catalog';
import { BACK_LANE, backLanes, curve, edgePath } from '@/lib/edgePath';
import { edgeFrom, inPoint, nodeHeight, outPoint, setEdge } from '@/lib/graph';
import { problems } from '@/lib/rules';
import { ED, SESS, curBot, curFlow, emit, toast } from '@/lib/store';
import { clearBadge, setSummary } from '@/lib/setLines';
import type { GNode, NodeType } from '@/lib/types';

type Drag = { kind: 'node' | 'pan'; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null;


function summary(n: GNode, flowName: (id: string) => string | undefined): string {
  const c = n.cfg || {};
  switch (n.type) {
    case 'start': return c.intent ? `인텐트 「${c.intent}」` : c.event || '시작 조건 없음';
    case 'message': return String(c.text || '').replace(/\n/g, ' ');
    case 'choice': return (c.options || []).map((o: { label: string }) => o.label).join(' · ') || '보기 없음';
    case 'form': return `항목 ${(c.fields || []).length}개` + ((c.fields || []).some((f: { type: string }) => f.type === 'phone_verify') ? ' · 휴대폰 인증' : '');
    case 'list': return typeof c.html === 'string' ? `${c.from === 'manual' ? `직접 입력 ${(c.rows || []).length}개` : c.source || '-'} · ${({ vertical: '세로', carousel: '가로', grid: '바둑판' } as Record<string, string>)[c.layout] || '세로'}` : `${c.source || '-'} · 칸 ${(c.columns || []).length}개`;
    case 'web': return `${c.from === 'html' ? '붙여 넣은 HTML' : (() => { try { return new URL(String(c.url || '').replace(/\{[a-z_][a-z0-9_]*\}/g, 'x')).hostname; } catch { return '주소 없음'; } })()} · ${c.display === 'sheet' ? '시트' : '카드'}`;
    case 'chart': return `${c.source || '원본 없음'} · ${c.kind === 'bar' ? '막대' : '선'} · 계열 ${Array.isArray(c.series) ? c.series.length : 0}개`;
    case 'condition': return `분기 ${(c.branches || []).length}개 + 그 외`;
    case 'set': return setSummary(c);
    case 'jump': { const name = flowName(c.flow); return name ? `→ ${name}` : '넘어갈 시나리오 없음'; }
    case 'module': { const name = flowName(c.module); return name ? `모듈 「${name}」` : '부를 모듈 없음'; }
    case 'end': return (c.result ? `결과 「${c.result}」 · ` : '') + (c.text ? String(c.text).replace(/\n/g, ' ') : '말 없이 끝');
    case 'tool': return c.part ? ({ member_find: '회원 찾기', reservation_list: '예약 내역 조회', reservation_change: '예약 변경 등록' } as Record<string, string>)[c.part] || c.part : n.missing ? `「${n.missing}」 도구 없음` : '도구 고르기 전';
    case 'handoff': return `넘길 값 ${(c.pass || []).length}개`;
    case 'doc': return `문서 ${(c.sources || []).length}개 · 기준 ${c.threshold}`;
  }
  return '';
}

export default function Canvas() {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>(null);
  const f = curFlow()!, bot = curBot();

  // 아래 맞춤(useLayoutEffect)보다 먼저 캔버스를 알려야 처음 열 때 맞춤이 된다 — 그래서 layout effect 로, 앞에 둔다.
  useLayoutEffect(() => { setCanvasEl(ref.current); return () => setCanvasEl(null); }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(ED.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY);
      else { ED.panX -= e.deltaX; ED.panY -= e.deltaY; emit(); }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  useLayoutEffect(() => {
    if (ED.fitPending) { ED.fitPending = false; fitView(); }
  });

  const probs = problems(f, bot), by: Record<string, 'err' | 'warn'> = {};
  probs.forEach((p) => { if (p.node && p.level !== 'info') by[p.node] = by[p.node] === 'err' || p.level === 'err' ? 'err' : 'warn'; });
  const at = SESS.test?.view?.debug.at, running = at && at.flow === f.id ? at.node : null;
  const byId: Record<string, GNode> = Object.fromEntries(f.graph.nodes.map((n) => [n.id, n]));
  const flowName = (id: string) => bot.flows.find((x) => x.id === id)?.name;

  const capture = (e: React.PointerEvent) => { try { ref.current?.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트·이미 놓은 포인터 */ } };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const t = e.target as Element;
    const dot = t.closest('.dot') as HTMLElement | null, nodeEl = t.closest('.gnode') as HTMLElement | null, edgeEl = t.closest('[data-edge]') as Element | null;
    if (dot && nodeEl) {
      const n = byId[nodeEl.dataset.node!], port = dot.dataset.dot!, p1 = outPoint(n, portsOf(n).indexOf(port));
      ED.connect = { from: n.id, port, p1, p2: p1 }; capture(e); e.preventDefault(); emit(); return;
    }
    if (nodeEl) { const n = byId[nodeEl.dataset.node!]; drag.current = { kind: 'node', id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false }; capture(e); return; }
    if (edgeEl) { select({ kind: 'edge', id: edgeEl.getAttribute('data-edge')! }, 'props'); return; }
    drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: ED.panX, oy: ED.panY, moved: false }; capture(e);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (ED.connect) { ED.connect.p2 = toWorld(e.clientX, e.clientY); emit(); return; }
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (d.kind === 'node') {
      if (!d.moved) pushUndo();
      d.moved = true;
      const n = byId[d.id!]; if (!n) return;
      n.x = Math.round(d.ox + dx / ED.zoom); n.y = Math.round(d.oy + dy / ED.zoom);
    } else { d.moved = true; ED.panning = true; ED.panX = d.ox + dx; ED.panY = d.oy + dy; }
    emit();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (ED.connect) {
      const c = ED.connect; ED.connect = null;
      const hit = document.elementFromPoint(e.clientX, e.clientY), tgt = hit && (hit.closest('.gnode') as HTMLElement | null);
      if (tgt && tgt.dataset.node !== c.from) { pushUndo(); setEdge(f.graph, c.from, c.port, tgt.dataset.node!); markDirty(); toast(`「${c.port}」 출구를 연결했습니다`); }
      emit(); return;
    }
    const d = drag.current; drag.current = null; ED.panning = false; if (!d) return;
    if (d.kind === 'node') {
      if (d.moved) { markDirty(); emit(); return; }
      ED.sel = { kind: 'node', id: d.id! }; if (ED.tab !== 'test' && ED.tab !== 'ai') ED.tab = 'props'; emit(); return;
    }
    if (!d.moved) { ED.sel = null; emit(); }
  };

  // 선마다 출구 · 입구 점과 지나갈 아래 높이 — 되돌아가는 선이 여럿이면 줄을 나눠 겹치지 않게 한다
  const geo = f.graph.edges.flatMap((e): [string, { x: number; y: number }, { x: number; y: number }, number][] => {
    const a = byId[e.from], b = byId[e.to]; if (!a || !b) return [];
    const idx = portsOf(a).indexOf(e.port); if (idx < 0) return [];
    const p2 = inPoint(b);
    return [[e.id, outPoint(a, idx), { x: p2.x - 4, y: p2.y }, Math.max(a.y + nodeHeight(a), b.y + nodeHeight(b))]];
  });
  const lanes = backLanes(geo), geoById = Object.fromEntries(geo.map((g) => [g[0], g]));
  const edges = f.graph.edges.map((e) => {
    const g = geoById[e.id]; if (!g) return null;
    const d = edgePath(g[1], g[2], g[3] + (lanes[e.id] ?? 0) * BACK_LANE);
    const tone = portTone(e.port), sel = ED.sel?.kind === 'edge' && ED.sel.id === e.id;
    return (
      <g key={e.id}>
        <path className="edge-hit" d={d} data-edge={e.id}><title>{e.port}</title></path>
        <path className={`edge t-${tone}${sel ? ' sel' : ''}`} d={d} markerEnd={`url(#arr-${sel ? 'sel' : tone})`} />
      </g>
    );
  });

  return (
    <div ref={ref} className={'canvas' + (ED.panning ? ' panning' : '')} tabIndex={0} aria-label="시나리오 캔버스"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerCancel={() => { ED.connect = null; drag.current = null; ED.panning = false; emit(); }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDrop={(e) => { e.preventDefault(); const t = e.dataTransfer.getData('text/plain') as NodeType; if (!TYPES[t]) return; const p = toWorld(e.clientX, e.clientY); addNode(t, p.x - 100, p.y - 20, false); }}>
      <div className="world" style={{ transform: `translate(${ED.panX}px, ${ED.panY}px) scale(${ED.zoom})` }}>
        <svg className="edges" aria-hidden="true">
          <defs>{(['ok', 'warn', 'err', 'nt', 'sel'] as const).map((t) => <marker key={t} id={`arr-${t}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path className={`m-${t}`} d="M0,0 L10,5 L0,10 z" /></marker>)}</defs>
          {edges}
          {ED.connect && <path className="edge temp" d={curve(ED.connect.p1, ED.connect.p2)} />}
        </svg>
        {f.graph.nodes.map((n) => {
          const T = TYPES[n.type], ports = portsOf(n), sel = ED.sel?.kind === 'node' && ED.sel.id === n.id, prob = by[n.id];
          return (
            <div key={n.id} data-node={n.id} style={{ left: n.x, top: n.y }}
              className={`gnode cat-${T.cat}${sel ? ' sel' : ''}${prob ? ' p-' + prob : ''}${running === n.id ? ' run' : ''}${n.ai ? ' ai' : ''}`}>
              {n.type !== 'start' && <i className="gn-in" />}
              <div className="gn-head"><span className="ic">{T.icon}</span>{T.label}<span className="sp" />{n.clear !== undefined && <span className="chip" title="이 노드에 들어올 때 실행 전에 비웁니다">{clearBadge(n.clear)}</span>}{n.ai && <span className="chip new">AI</span>}{prob === 'err' ? <span className="chip err">오류</span> : prob === 'warn' ? <span className="chip warn">확인</span> : null}</div>
              <div className="gn-title" title={n.title}>{n.title}</div>
              <div className="gn-sum">{summary(n, flowName)}</div>
              {ports.length > 0 && (
                <div className="gn-ports">
                  {ports.map((p) => (
                    <div key={p} className={`gn-port t-${portTone(p)}${edgeFrom(f.graph, n.id, p) ? ' linked' : ''}`} data-port={p}>
                      <span>{p}</span><i className="dot" data-dot={p} title="끌어서 다음 노드에 놓으면 연결" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="zoombar">
        <button type="button" aria-label="축소" onClick={() => zoomAt(ED.zoom / 1.15)}>−</button>
        <span>{Math.round(ED.zoom * 100)}%</span>
        <button type="button" aria-label="확대" onClick={() => zoomAt(ED.zoom * 1.15)}>+</button>
        <button type="button" onClick={() => fitView(true)}>맞춤</button>
      </div>
      <div className="canvas-hint">배경 끌기: 이동 · ⌘/Ctrl+휠: 확대 · 출구 점을 끌어 다음 노드에 놓으면 연결 · Delete: 지우기</div>
    </div>
  );
}
