// 화면 상태 — 한 곳에서 바꾸고(emit) 화면 전체를 다시 그린다.
// 그래프 편집은 한 번에 여러 칸을 바꾸는 일이 많아, 불변 갱신 대신 이 방식을 그대로 옮겼다(규모가 커지면 상태 라이브러리로 나눈다).
import { useSyncExternalStore } from 'react';
import type { ReleaseStatus } from './api';
import type { TestSession } from './preview';
import type { BotSettings } from './settings';
import type { Bot, Point } from './types';

/** 화면 — `refs`(규칙 · 참고)만 봇과 상관없는 화면이고, 나머지는 지금 고른 봇의 화면이다. */
export type Route = 'bots' | 'home' | 'skin' | 'flows' | 'editor' | 'intents' | 'entities' | 'contexts' | 'parts' | 'knowledge' | 'release' | 'stats' | 'logs' | 'refs' | 'flowmap';
export type RightTab = 'props' | 'test' | 'problems' | 'vars' | 'ai';
export type Selection = { kind: 'node' | 'edge'; id: string } | null;

// 모달마다 칸이 달라 느슨하게 둔다(Modals.tsx 가 kind 별로 읽는다).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ModalState = { kind: 'newbot' | 'newflow' | 'publish' | 'leave' | 'export' | 'reset' | 'conflict'; [key: string]: any } | null;

export const S = {
  bots: [] as Bot[],
  botId: 'b1',
  route: 'bots' as Route,
  flowId: null as string | null,
  modal: null as ModalState,
  flowFilter: '전체',
  flowSearch: '',
  confirmDel: null as string | null,
  partsView: 'planner' as 'planner' | 'dev',
  knowledgeQ: '',
  intentQ: '',
  /** 인텐트 화면에서 펼쳐 보는 인텐트 · 엔터티 화면에서 고치는 엔터티(id, 새로 만들 때는 '+') */
  intentOpen: '',
  entityOpen: '',
  loading: true,
  loadError: '',
  /** 설계 서비스의 상태 — 읽기 전용 데모인지, 「처음 데이터로 되돌리기」를 쓸 수 있는 곳(로컬 개발 환경)인지 */
  readOnly: false,
  resettable: false,
  saving: false,
  /** 스킨 · 인트로를 저장할 때 서버가 돌려준 검사 문장 */
  settingsError: '',
  toast: null as { text: string; key: number } | null,
};

export const ED = {
  toolResults: {} as Record<string, string>,
  sel: null as Selection,
  zoom: 0.8,
  panX: 30,
  panY: 30,
  tab: 'props' as RightTab,
  undo: [] as string[],
  redo: [] as string[],
  undoArmed: false,
  testFrom: 'flow' as 'flow' | 'bot',
  debug: true,
  aiLog: [] as [string, string][],
  aiBusy: false,
  /** 자동 정렬 계산 중(ELK 불러오는 중 포함) */
  layoutBusy: false,
  aiPrompt: '',
  fixText: '',
  fixMsg: '',
  fitPending: false,
  panning: false,
  connect: null as null | { from: string; port: string; p1: Point; p2: Point },
};

/** 테스트 탭의 대화 — 대화 실행 서비스의 미리보기 세션(preview.ts) */
export const SESS: { test: TestSession | null } = { test: null };

/** 봇별 스킨 · 인트로. `saved` 는 서버에 있는 값, `draft` 는 고치는 중인 값(저장하거나 되돌리면 지운다). */
/** rev 는 서버가 준 스킨 · 인트로의 판 — 저장할 때 돌려보내 다른 곳에서 먼저 저장했으면 409 를 받는다 */
/** 인텐트 · 엔터티(nlu)와 변수 목록(contexts)을 불러온 판 — 저장할 때 실어 보내 다른 탭이 먼저 저장했으면 서버가 409 로 막는다. 서버가 판을 주지 않으면 비어 있고, 그때는 싣지 않는다 */
export const REV: { nlu: Record<string, string | undefined>; contexts: Record<string, string | undefined> } = { nlu: {}, contexts: {} };
export const SETTINGS: { saved: Record<string, BotSettings>; draft: Record<string, BotSettings>; rev: Record<string, string | undefined> } = { saved: {}, draft: {}, rev: {} };

/** 봇별 릴리스 상태 — 공개 · 학습 · 스킨 저장이 대화 실행 서비스에 반영됐는지. 서버에 물어서 채운다 */
export const RELEASES: Record<string, ReleaseStatus> = {};

let version = 0;
const listeners = new Set<() => void>();
export function emit() { version++; listeners.forEach((l) => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useStudio() { return useSyncExternalStore(subscribe, () => version, () => 0); }

export const curBot = (): Bot => S.bots.find((b) => b.id === S.botId) || S.bots[0];
export const curFlow = () => (curBot()?.flows || []).find((f) => f.id === S.flowId);
export const flowById = (id: string) => (curBot()?.flows || []).find((f) => f.id === id);
/** 휴대폰 번호의 대조 값. 테스트 탭의 대화는 이 브라우저 안에서만 돌고 저장하지 않아서 번호를 그대로 견준다(실행 서비스는 열쇠로 만든 값만 남긴다). */
export const phoneKey = (digits: string) => digits;
export const selNode = () => { const f = curFlow(); return f && ED.sel && ED.sel.kind === 'node' ? f.graph.nodes.find((n) => n.id === ED.sel!.id) : undefined; };

let toastKey = 0;
export function toast(text: string) { S.toast = { text, key: ++toastKey }; emit(); }
