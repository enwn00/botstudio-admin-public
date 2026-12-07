// 흐름 사이의 관계 — 흐름 지도(그림)와 시나리오 목록의 「부르는 것 · 부르는 곳 · 넘어가는 곳」 칸이 쓴다(4-F A1).
// 서버에 따로 묻지 않는다: 관리자 화면이 이미 받은 흐름들(GET /bots 의 flows[] — graph · live.graph)에서 노드를 읽어 모은다.
//   부름   = 「모듈 부르기」 노드(cfg.module) — 결과를 받아 돌아온다. results 는 그 노드에서 이어 둔 결과 출구
//   넘어감 = 「다른 흐름으로」 노드(cfg.flow) — 돌아오지 않는다
//   입구   = 시작 노드 — 시나리오는 인텐트(cfg.intent), 기본 흐름은 이벤트(cfg.event)
// 상담사 노드(handoff)는 흐름 사이 관계가 아니라 흐름 안에서 끝나는 곳이라 handoffs 로 따로 센다.
import { startOf } from './graph';
import type { Bot, Flow, GNode, Graph } from './types';

export interface FlowCall { flow: string; via: string; results: string[] }
export interface FlowJump { flow: string; via: string }
export interface FlowLinks {
  id: string;
  name: string;
  kind: Flow['kind'];
  active: boolean;
  archived: boolean;
  entry: { intent: string } | { event: string } | null;
  /** 이 흐름이 부르는 모듈 */
  calls: FlowCall[];
  /** 이 흐름을 부르는 곳(모듈일 때) */
  calledBy: FlowCall[];
  /** 이 흐름이 넘어가는 곳 */
  jumpsTo: FlowJump[];
  /** 이 흐름으로 넘어오는 곳 */
  jumpedFrom: FlowJump[];
  /** 흐름 안의 상담사 노드 수 */
  handoffs: number;
  /** 부르거나 넘어가는 곳이 없는 흐름 id(지운 흐름 등) — 지도에 경고로 보인다 */
  broken: string[];
}

const graphOf = (f: Flow, live: boolean): Graph | null => (live ? f.live?.graph ?? null : f.graph);
const resultsOf = (g: Graph, n: GNode) => g.edges.filter((e) => e.from === n.id).map((e) => e.port);

/**
 * 흐름마다의 관계. live 면 운영 버전(공개한 그래프)으로 본다 — 공개 전 흐름은 관계가 없는 것으로 본다.
 * 보관한 흐름도 넣는다(archived) — 화면이 숨길지 고른다
 */
export function flowLinks(bot: Bot, { live = false }: { live?: boolean } = {}): FlowLinks[] {
  const ids = new Set(bot.flows.map((f) => f.id));
  const out = new Map<string, FlowLinks>(bot.flows.map((f) => {
    const g = graphOf(f, live), st = g ? startOf(g) : undefined;
    const entry = !st ? null : st.cfg.intent ? { intent: String(st.cfg.intent) } : st.cfg.event ? { event: String(st.cfg.event) } : null;
    return [f.id, { id: f.id, name: f.name, kind: f.kind, active: f.active, archived: !!f.archived, entry, calls: [], calledBy: [], jumpsTo: [], jumpedFrom: [], handoffs: 0, broken: [] }];
  }));
  for (const f of bot.flows) {
    const g = graphOf(f, live), me = out.get(f.id)!;
    if (!g) continue;
    for (const n of g.nodes) {
      if (n.type === 'handoff') me.handoffs++;
      const target = n.type === 'module' ? String(n.cfg.module ?? '') : n.type === 'jump' ? String(n.cfg.flow ?? '') : '';
      if (!target) continue;
      if (!ids.has(target)) { if (!me.broken.includes(target)) me.broken.push(target); continue; }
      if (n.type === 'module') {
        const results = resultsOf(g, n);
        me.calls.push({ flow: target, via: n.title, results });
        out.get(target)!.calledBy.push({ flow: f.id, via: n.title, results });
      } else {
        me.jumpsTo.push({ flow: target, via: n.title });
        out.get(target)!.jumpedFrom.push({ flow: f.id, via: n.title });
      }
    }
  }
  return [...out.values()];
}
