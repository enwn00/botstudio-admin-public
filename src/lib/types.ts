// 시나리오(그래프) 데이터 모양. botstudio-admin 과 botstudio-chat 에 같은 사본이 있다.

export type NodeType =
  | 'start' | 'message' | 'choice' | 'form' | 'list' | 'condition'
  | 'set' | 'jump' | 'end' | 'tool' | 'handoff' | 'doc';

// 노드 설정은 종류마다 칸이 달라 느슨하게 둔다(rules.ts·Inspector.tsx 가 종류별로 읽는다).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Cfg = Record<string, any>;

export interface GNode {
  id: string;
  type: NodeType;
  title: string;
  cfg: Cfg;
  x: number;
  y: number;
  ai?: boolean;
  aiNote?: string;
  missing?: string;
}

export interface GEdge { id: string; from: string; port: string; to: string }
export interface Graph { nodes: GNode[]; edges: GEdge[] }

export type FlowKind = '일반' | '시작' | '폴백' | '상담사' | '이벤트';

export interface LiveVersion { ver: number; graph: Graph; at: string }

export interface Flow {
  id: string;
  name: string;
  kind: FlowKind;
  active: boolean;
  graph: Graph;
  /** 마지막으로 서버에 저장한 그래프 — 저장 안 됨 판정·버리고 나가기 기준 */
  saved: Graph;
  /** 마지막으로 저장한 이름 — 이름만 바꿔도 「저장 안 됨」으로 본다 */
  savedName: string;
  live: LiveVersion | null;
  updated: string;
  dirty: boolean;
}

export interface Intent { name: string; keys: string[] }
export interface ContextDef { name: string; desc: string; group: string }
export interface PublishHistory { flow: string; ver: number; at: string; memo: string }
export interface EvalResult { q: string; expect: string; ok: boolean; got: string }

export interface Bot {
  id: string;
  name: string;
  desc: string;
  channels: string[];
  created: string | null;
  intents: Intent[];
  contexts: ContextDef[];
  flows: Flow[];
  history: PublishHistory[];
  evals: [string, string][];
  evalRun: EvalResult[] | null;
}

export interface VarInfo {
  key: string;
  label: string;
  type: 'text' | 'number' | 'choice' | 'list';
  options?: string[];
  sys?: boolean;
  from: string[];
}

export interface Problem { level: 'err' | 'warn' | 'info'; node?: string; port?: string; text: string; ctx?: string }

export interface Point { x: number; y: number }
