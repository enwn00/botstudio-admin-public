// 화면에 보이는 이름. 저장되는 값(kind 등)은 그대로 두고, 사람이 읽는 말만 여기서 정한다.
import type { FlowKind } from './types';

/** 흐름 종류의 이름 */
export const KIND_NAME: Record<FlowKind, string> = { '일반': '시나리오', '모듈': '모듈', '시작': '시작 인사', '폴백': '못 알아들었을 때', '상담사': '상담사 연결', '이벤트': '이벤트' };
/** 그 흐름이 언제 시작되는지 */
export const KIND_WHEN: Record<FlowKind, string> = { '일반': '인텐트로 시작', '모듈': '다른 시나리오가 부를 때', '시작': '대화방이 열릴 때', '폴백': '알아듣지 못한 말이 왔을 때', '상담사': '고객이 상담사를 찾을 때', '이벤트': '외부 이벤트가 왔을 때' };
/** 기본 흐름 = 봇이 정해진 때 부르는 흐름(시작 인사 · 못 알아들었을 때 · 상담사 연결 …) */
export const isBasicFlow = (k: FlowKind) => k !== '일반' && k !== '모듈';
export const isModule = (k: FlowKind) => k === '모듈';
/** 목록 · 편집기에 붙는 표시 — 언제 시작되는지는 「시작 조건」 칸이 따로 보여 준다 */
export const kindLabel = (k: FlowKind) => (k === '일반' ? '시나리오' : k === '모듈' ? '모듈' : '기본 흐름');
export const kindTone = (k: FlowKind) => (k === '일반' ? '' : k === '모듈' ? ' brand' : ' info');
