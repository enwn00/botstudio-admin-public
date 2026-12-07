// 테스트 대화의 빠른 단추(엔진 E F-2) — 고객 화면(chat ChatApp)의 [상담사 연결] · [처음으로]와 같은 규칙.
// 늘 보이고, 답을 기다리는 동안만 막는다. [처음으로]는 고객이 한 말이 있으면 먼저 묻고 새 대화를 연다.

/** [상담사 연결]이 보내는 말 — 고객 화면과 같은 글 */
export const HANDOFF_SAY = '상담사 연결해 주세요';
/** [처음으로] 확인 질문 — 고객 화면과 같은 글 */
export const RESTART_ASK = '지금까지의 대화를 지우고 처음으로 돌아갈까요?';

/** [처음으로]를 누를 때 먼저 물을지 — 고객이 한 말이 하나라도 있으면 묻는다 */
export const needsRestartAsk = (messages: readonly { type: string }[] | undefined): boolean => !!messages?.some((m) => m.type === 'user');

/** 단추를 막을지 — 답을 기다리는 동안. 테스트는 세션을 여는 중에도 막는다(보낼 곳이 없어서) */
export const quickBlocked = (t: { busy: boolean; id: string | null }): { handoff: boolean; restart: boolean } => ({ handoff: t.busy || !t.id, restart: t.busy });
