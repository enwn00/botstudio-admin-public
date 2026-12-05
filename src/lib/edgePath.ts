// 편집기 선 모양. 앞으로 가는 선은 곡선, 되돌아가는 선(받는 노드가 내보내는 노드보다 왼쪽)은
// 노드를 가로지르지 않게 두 노드 아래로 돌려 그린다.
export interface Point { x: number; y: number }

const f = (n: number) => n.toFixed(1);

export const curve = (a: Point, b: Point) => {
  const dx = Math.max(50, Math.abs(b.x - a.x) * 0.5);
  return `M${f(a.x)},${f(a.y)} C${f(a.x + dx)},${f(a.y)} ${f(b.x - dx)},${f(b.y)} ${f(b.x)},${f(b.y)}`;
};

/** 받는 쪽 입구가 내보내는 출구보다 이만큼 오른쪽에 있지 않으면 되돌아가는 선으로 본다 */
const MIN_FORWARD = 40;
const OUT = 20, BELOW = 24, R = 8;

export const isBackEdge = (from: Point, to: Point) => to.x < from.x + MIN_FORWARD;

/**
 * 선 경로. from = 출구 점, to = 입구 점, bottom = 두 노드 중 더 아래 끝 y(되돌아가는 선이 지나갈 높이를 정함).
 * 되돌아가는 선: 출구에서 오른쪽 → 아래로 → 왼쪽으로 → 위로 → 입구. 모서리는 둥글게.
 */
export function edgePath(from: Point, to: Point, bottom: number): string {
  if (!isBackEdge(from, to)) return curve(from, to);
  const x1 = from.x + OUT, x2 = to.x - OUT, y = bottom + BELOW;
  return [
    `M${f(from.x)},${f(from.y)}`,
    `H${f(x1 - R)} Q${f(x1)},${f(from.y)} ${f(x1)},${f(from.y + R)}`,
    `V${f(y - R)} Q${f(x1)},${f(y)} ${f(x1 - R)},${f(y)}`,
    `H${f(x2 + R)} Q${f(x2)},${f(y)} ${f(x2)},${f(y - R)}`,
    `V${f(to.y + R)} Q${f(x2)},${f(to.y)} ${f(x2 + R)},${f(to.y)}`,
    `H${f(to.x)}`,
  ].join(' ');
}
