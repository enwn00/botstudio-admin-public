// 편집기 자동 정렬 — ELK layered(층 나누기) 로 노드 자리를 정한다.
// elkjs 가 커서 정렬 단추를 누를 때만 불러온다(actions.ts 의 동적 import). 대화 실행 쪽과 나눠 쓰는 graph.ts 에는 넣지 않는다.
//  - 되돌아가는 선: ELK 가 정렬 계산에서 잠시 뒤집어 놓고(cycle breaking) 층을 매긴다. 그리는 것은 edgePath.ts 가 바깥으로 돌린다
//  - 층: 가장 긴 경로 기준(LONGEST_PATH), 엇갈림 줄이기: 층마다 barycenter 로 훑기(LAYER_SWEEP)
//  - 출구: 노드 오른쪽에 화면과 같은 자리(FIXED_POS)로 두어 분기 출구 순서대로 위아래에 놓인다. 노드 크기도 실제 크기
//  - 시작에서 닿지 않는 노드는 따로 정렬해 아래쪽에 묶어 둔다
import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode, ElkPort } from 'elkjs/lib/elk-api';
import { NODE_W, nodeHeight } from './graph';
import type { GNode, Graph } from './types';

export type Pos = Record<string, { x: number; y: number }>;

const MARGIN = 40;
/** 붙어 있는 묶음과 닿지 않는 노드 묶음 사이 */
const GROUP_GAP = 120;
const IN_Y = 23;
const outY = (i: number) => 90 + 24 * i;

const OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'POLYLINE',
  'elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST',
  'elk.layered.layering.strategy': 'LONGEST_PATH',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.spacing.nodeNode': '40',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.spacing.edgeNode': '20',
  'elk.padding': '[top=0,left=0,bottom=0,right=0]',
  'elk.separateConnectedComponents': 'true',
  'elk.spacing.componentComponent': '60',
};

let elk: InstanceType<typeof ELK> | null = null;

/** 시작 노드에서 선을 따라 닿는 노드 id */
export function reachable(g: Graph): Set<string> {
  const start = g.nodes.find((n) => n.type === 'start');
  const seen = new Set<string>();
  if (!start) return seen;
  const q = [start.id];
  seen.add(start.id);
  while (q.length) {
    const id = q.shift()!;
    for (const e of g.edges) if (e.from === id && !seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
  }
  return seen;
}

async function run(nodes: GNode[], g: Graph, ports: (n: GNode) => string[]): Promise<Pos> {
  const ids = new Set(nodes.map((n) => n.id));
  const portList = new Map<string, string[]>();
  const children: ElkNode[] = nodes.map((n) => {
    const list = ports(n).slice();
    // 출구 목록에 없는 이름의 선(설정을 바꿔 남은 선)도 자리를 준다
    g.edges.forEach((e) => { if (e.from === n.id && !list.includes(e.port)) list.push(e.port); });
    portList.set(n.id, list);
    const elkPorts: ElkPort[] = list.map((p, i) => ({ id: `${n.id}::out::${i}`, x: NODE_W, y: outY(i), width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST', 'elk.port.index': String(i) } }));
    if (n.type !== 'start') elkPorts.unshift({ id: `${n.id}::in`, x: 0, y: IN_Y, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } });
    return {
      id: n.id, width: NODE_W, height: Math.max(nodeHeight(n), 79 + 24 * list.length), ports: elkPorts,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS', ...(n.type === 'start' ? { 'elk.layered.layering.layerConstraint': 'FIRST' } : {}) },
    };
  });
  const edges: ElkExtendedEdge[] = g.edges
    .filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to)
    .map((e) => ({ id: e.id, sources: [`${e.from}::out::${portList.get(e.from)!.indexOf(e.port)}`], targets: [`${e.to}::in`] }));
  elk ??= new ELK();
  const out = await elk.layout({ id: 'root', layoutOptions: OPTIONS, children, edges });
  const pos: Pos = {};
  (out.children || []).forEach((c) => { pos[c.id] = { x: c.x ?? 0, y: c.y ?? 0 }; });
  return pos;
}

/** 묶음을 (x, y) 에서 시작하게 옮긴다. 옮긴 뒤 아래 끝 y 를 돌려준다 */
function place(pos: Pos, nodes: GNode[], x: number, y: number): number {
  const minX = Math.min(...nodes.map((n) => pos[n.id].x)), minY = Math.min(...nodes.map((n) => pos[n.id].y));
  let bottom = y;
  nodes.forEach((n) => {
    const p = pos[n.id];
    p.x = Math.round(p.x - minX + x); p.y = Math.round(p.y - minY + y);
    bottom = Math.max(bottom, p.y + nodeHeight(n));
  });
  return bottom;
}

/** 그래프의 새 노드 자리를 계산한다(그래프는 바꾸지 않음). ports 는 노드의 출구 이름 목록(화면 순서) */
export async function elkLayout(g: Graph, ports: (n: GNode) => string[]): Promise<Pos> {
  if (!g.nodes.length) return {};
  const reach = reachable(g);
  const main = reach.size ? g.nodes.filter((n) => reach.has(n.id)) : g.nodes;
  const rest = reach.size ? g.nodes.filter((n) => !reach.has(n.id)) : [];
  const pos = await run(main, g, ports);
  const bottom = place(pos, main, MARGIN, MARGIN);
  if (rest.length) {
    const p2 = await run(rest, g, ports);
    place(p2, rest, MARGIN, bottom + GROUP_GAP);
    Object.assign(pos, p2);
  }
  return pos;
}

/** 두 노드가 겹치는가(테스트 · 확인용) */
export function overlaps(g: Graph, gap = 0): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < g.nodes.length; i++) for (let j = i + 1; j < g.nodes.length; j++) {
    const a = g.nodes[i], b = g.nodes[j];
    if (a.x < b.x + NODE_W + gap && b.x < a.x + NODE_W + gap && a.y < b.y + nodeHeight(b) + gap && b.y < a.y + nodeHeight(a) + gap) out.push([a.id, b.id]);
  }
  return out;
}
