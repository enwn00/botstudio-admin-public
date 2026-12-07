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
/** 되돌아가는 선이 출구에서 오른쪽으로 나가는 폭 · 아래 노드 밑으로 내려가는 깊이 — 그림 크기를 잡을 때도 쓴다 */
export const OUT = 20, BELOW = 24;
const R = 8;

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

/** 되돌아가는 선끼리 같은 높이를 지나 겹치지 않게 한 줄씩 아래로 내리는 간격 */
export const BACK_LANE = 14;

/**
 * 되돌아가는 선마다 줄 번호 — 같은 아래 높이(bottom)를 지나는 선이 여럿이면 0, 1, 2 … 를 매겨 겹치지 않게 한다.
 * items: [선 id, 출구 점, 입구 점, bottom]. 앞으로 가는 선은 줄 번호가 없다.
 */
export function backLanes(items: [string, Point, Point, number][]): Record<string, number> {
  const out: Record<string, number> = {}, used: { bottom: number; lo: number; hi: number; lane: number }[] = [];
  items.filter(([, a, b]) => isBackEdge(a, b)).forEach(([id, a, b, bottom]) => {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    // 가로로 겹치고 지나는 높이가 가까운 선이 이미 쓴 줄은 건너뛴다
    const taken = new Set(used.filter((u) => Math.abs(u.bottom - bottom) < BACK_LANE * 4 && u.lo <= hi && lo <= u.hi).map((u) => u.lane));
    let lane = 0; while (taken.has(lane)) lane++;
    used.push({ bottom, lo, hi, lane }); out[id] = lane;
  });
  return out;
}
