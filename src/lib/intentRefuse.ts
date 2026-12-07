// 거절 · 범위 밖 인텐트(엔진 E-2)의 관리자 화면 쪽 검사 · 저장 모양. nlu.ts 는 runtime 과 같은 사본이라 관리자만 쓰는 것은 여기 둔다.
/** 서버(BotNlu)와 같은 검사 — 거절로 표시한 인텐트는 간편 답변이 있어야 한다. 문제가 없으면 '' */
export const refuseError = (name: string, answer: string, refuse: boolean): string =>
  refuse && !answer.trim() ? `「${name}」: 거절로 표시한 인텐트에는 간편 답변(거절할 때 할 말)을 넣어 주세요.` : '';
/** 저장할 모양 — 켤 때만 refuse: true, 끄면 칸을 뺀다(서버도 true 만 남긴다) */
export function withRefuse<T extends { refuse?: boolean }>(it: T, on: boolean): T {
  if (on) it.refuse = true; else delete it.refuse;
  return it;
}
