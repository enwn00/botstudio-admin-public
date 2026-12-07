// 흐름 지도 그림(4-F A2)의 자리 계산 — 입구 두 곳(인트로 메뉴 · 시작 인사), 시나리오 · 기본 흐름, 모듈을 세 열로 놓고 부름 · 넘어감을 화살표로 잇는다.
import { BELOW, OUT } from './edgePath';
import type { FlowLinks } from './flowLinks';

export const MAP = { w: 180, h: 44, gapX: 90, gapY: 16, pad: 16 } as const;
/** 되돌아가는 선이 지나갈 바닥 줄을 나눠 내리는 간격(FlowMap 의 i % 3 * 6, 최대 12) */
export const MAP_LANE_MAX = 12;
/** 선 굵기(.fm-e.entry 2.5) · 화살촉이 그림 밖으로 잘리지 않게 두는 여유 */
const EDGE_ROOM = 6;

export interface MapBox { id: string; label: string; col: number; x: number; y: number; kind: string; off: boolean }
export interface MapEdge { from: string; to: string; kind: 'entry' | 'call' | 'jump'; label: string }

/** 상자와 화살표 — introTargets 는 인트로 메뉴 말을 나눠 나온 흐름 id(메뉴 이름 → 흐름) */
export function flowMap(links: FlowLinks[], introTargets: { label: string; flowId: string }[]): { boxes: MapBox[]; edges: MapEdge[]; width: number; height: number } {
  const live = links.filter((l) => !l.archived);
  const cols: [string, FlowLinks[]][] = [
    ['entry', []],
    ['main', live.filter((l) => l.kind !== '모듈')],
    ['module', live.filter((l) => l.kind === '모듈')],
  ];
  const boxes: MapBox[] = [];
  const place = (col: number, i: number) => ({ x: MAP.pad + col * (MAP.w + MAP.gapX), y: MAP.pad + i * (MAP.h + MAP.gapY) });
  boxes.push({ id: '@intro', label: '인트로 메뉴', col: 0, ...place(0, 0), kind: '입구', off: false });
  boxes.push({ id: '@greet', label: '시작 인사', col: 0, ...place(0, 1), kind: '입구', off: false });
  cols.slice(1).forEach(([, ls], k) => ls.forEach((l, i) => boxes.push({ id: l.id, label: l.name, col: k + 1, ...place(k + 1, i), kind: l.kind, off: !l.active })));
  const has = new Set(boxes.map((b) => b.id));
  const edges: MapEdge[] = [];
  introTargets.forEach((t) => { if (has.has(t.flowId) && !edges.some((e) => e.from === '@intro' && e.to === t.flowId)) edges.push({ from: '@intro', to: t.flowId, kind: 'entry', label: t.label }); });
  live.filter((l) => l.kind === '시작').forEach((l) => edges.push({ from: '@greet', to: l.id, kind: 'entry', label: '' }));
  live.forEach((l) => {
    l.calls.forEach((c) => { if (has.has(c.flow)) edges.push({ from: l.id, to: c.flow, kind: 'call', label: c.via }); });
    l.jumpsTo.forEach((j) => { if (has.has(j.flow)) edges.push({ from: l.id, to: j.flow, kind: 'jump', label: j.via }); });
  });
  const rows = Math.max(2, ...cols.map(([, ls]) => ls.length));
  // 되돌아가는 선은 오른쪽 열 상자 밖으로 OUT 만큼, 마지막 줄 상자 밑으로 줄 간격 + BELOW 만큼 나가므로 그만큼 그림을 넓힌다
  const lastBottom = MAP.pad + rows * (MAP.h + MAP.gapY) - MAP.gapY;
  return {
    boxes, edges,
    width: MAP.pad + 3 * MAP.w + 2 * MAP.gapX + Math.max(MAP.pad, OUT + EDGE_ROOM),
    height: Math.max(MAP.pad * 2 + rows * (MAP.h + MAP.gapY), lastBottom + MAP_LANE_MAX + BELOW + EDGE_ROOM),
  };
}
