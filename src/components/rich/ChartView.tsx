'use client';

// 차트 메시지를 그린다 — 고객 채팅창(botstudio-chat), 관리자 테스트 탭 · 대화 기록 · 차트 설정 창의 미리보기(botstudio-admin)가 같은 사본을 쓴다(check-shared-code.sh).
// 실행 서비스는 HTML 이 아니라 데이터(가로축 이름 · 계열 값 · 한 줄 요약)만 보낸다 — 여기서 라이브러리 없이 SVG 로 그린다.
// 화면 읽기 도구에는 SVG 를 role="img" + 요약으로 알리고, 같은 값의 표를 늘 DOM 에 둔다([표로 보기]를 닫아 두어도 읽힌다).
// SVG 는 viewBox 로 말풍선 폭에 맞춰 줄어든다(375px 에서도 가로 스크롤 없음). 가로축 이름이 많으면 건너뛰어 보이고, 세로축 눈금은 4~5개.
import { useId, useState, type PointerEvent } from 'react';
import './chart.css';

export type ChartColor = 'blue' | 'orange' | 'green' | 'purple' | 'red';
/** 실행 서비스의 차트 메시지(botstudio-runtime/src/conversation.ts 의 ViewMessage chart, engine/chart.ts ChartShown) */
export interface ChartMessage {
  index: number;
  type: 'chart';
  kind: 'line' | 'bar';
  title: string;
  desc: string;
  unit: string;
  labels: string[];
  /** values 는 labels 와 같은 차례. null 은 읽지 못한 값(선은 끊고 막대는 비우고, 표에는 「—」) */
  series: { label: string; color: ChartColor; values: (number | null)[] }[];
  summary: string;
  /** 대화가 길어 지난 차트를 줄여 두었다 — 요약만 남는다 */
  compacted?: boolean;
}

const W = 320, H = 180, PAD = { l: 44, r: 10, t: 10, b: 26 };
/** 표를 접기 전에 보일 줄 수 */
const TABLE_FOLD = 20;

/** 세 자리마다 쉼표 — 소수는 둘째 자리까지 */
export const chartNum = (n: number): string => {
  const [whole, frac] = (Math.round(n * 100) / 100).toString().split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? `.${frac}` : '');
};
/** 눈금 간격 — 1 · 2 · 5 × 10ⁿ 가운데 눈금이 4~5개가 되는 것 */
function niceStep(span: number): number {
  const raw = span / 4, pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * pow).find((s) => span / s <= 5) ?? 10 * pow;
}
/** 세로축 범위와 눈금 — 0 을 늘 넣는다(막대가 0 에서 자란다) */
export function chartScale(values: number[]): { lo: number; hi: number; ticks: number[] } {
  let lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  if (lo === hi) hi = lo + 1;
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}
/** 가로축 이름을 몇 개마다 보일까 — 겹치지 않게 6개 안팎 */
export const labelEvery = (n: number): number => Math.max(1, Math.ceil(n / 6));

export function ChartView({ m }: { m: ChartMessage }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [all, setAll] = useState(false);
  const unit = m.unit;
  const head = (m.title || m.desc) && (
    <div className="cht-head">
      {m.title && <p className="cht-title">{m.title}</p>}
      {m.desc && <p className="cht-desc">{m.desc}</p>}
    </div>
  );
  if (m.compacted || !m.labels.length) {
    return <div className="cht">{head}<p className="cht-summary">{m.summary}</p>{m.compacted && <p className="cht-note">지난 차트라 요약만 남았어요.</p>}</div>;
  }
  const n = m.labels.length, multi = m.series.length > 1;
  const { lo, hi, ticks } = chartScale(m.series.flatMap((s) => s.values.filter((v): v is number => v !== null)));
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b, band = iw / n;
  const x = (i: number) => PAD.l + band * (i + 0.5);
  const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo)) * ih;
  const every = labelEvery(n);
  const cell = (v: number | null) => (v === null ? '—' : `${chartNum(v)}${unit}`);
  const tip = hover === null ? '' : `${m.labels[hover]} · ${m.series.map((s) => `${s.label} ${cell(s.values[hover])}`).join(' · ')}`;
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.floor((px - PAD.l) / band);
    setHover(i >= 0 && i < n ? i : null);
  };
  const barW = Math.max(1, Math.min(18, (band * 0.7) / m.series.length));
  // 닫혀 있을 때(화면 읽기 도구만 읽음)는 모든 줄, 열었을 때는 20줄까지 보이고 [더 보기]
  const rows = !table || all ? m.labels.map((_l, i) => i) : m.labels.slice(0, TABLE_FOLD).map((_l, i) => i);
  return (
    <div className="cht">
      {head}
      <div className="cht-frame">
        <svg className="cht-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={m.summary} onPointerMove={at} onPointerDown={at} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t} className="cht-tick">
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'zero' : ''} />
              <text x={PAD.l - 4} y={y(t)} dy="0.32em" textAnchor="end">{chartNum(t)}</text>
            </g>
          ))}
          {m.labels.map((l, i) => (i % every === 0 ? <text key={i} className="cht-xl" x={x(i)} y={H - 8} textAnchor="middle">{l.length > 8 ? `${l.slice(0, 7)}…` : l}</text> : null))}
          {hover !== null && <rect className="cht-hover" x={PAD.l + band * hover} y={PAD.t} width={band} height={ih} />}
          {m.series.map((s, si) => (m.kind === 'bar'
            ? <g key={si} className={`cht-s c-${s.color}`}>{s.values.map((v, i) => (v === null ? null : <rect key={i} x={x(i) - (barW * m.series.length) / 2 + barW * si} y={Math.min(y(v), y(0))} width={barW} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={1.5} />))}</g>
            : <g key={si} className={`cht-s c-${s.color}`}>
              <path d={s.values.map((v, i) => (v === null ? '' : `${i === 0 || s.values[i - 1] === null ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('')} />
              {s.values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4 : n > 31 ? 1.8 : 2.8} />))}
            </g>))}
        </svg>
        {tip && <p className="cht-tip" aria-hidden="true">{tip}</p>}
      </div>
      {multi && <ul className="cht-legend" aria-hidden="true">{m.series.map((s) => <li key={s.label} className={`c-${s.color}`}><i />{s.label}</li>)}</ul>}
      <p className="cht-summary" aria-hidden="true">{m.summary}</p>
      <button type="button" className="cht-btn" aria-expanded={table} aria-controls={`${id}-t`} onClick={() => setTable(!table)}>{table ? '표 닫기' : '표로 보기'}</button>
      <div id={`${id}-t`} className={table ? 'cht-table' : 'cht-table cht-sr'}>
        <table>
          <caption>{m.title || '차트'} 값{unit ? `(단위: ${unit})` : ''}</caption>
          <thead><tr><th scope="col">항목</th>{m.series.map((s) => <th key={s.label} scope="col">{s.label}</th>)}</tr></thead>
          <tbody>{rows.map((i) => <tr key={i}><th scope="row">{m.labels[i]}</th>{m.series.map((s) => <td key={s.label}>{cell(s.values[i])}</td>)}</tr>)}</tbody>
        </table>
        {table && n > TABLE_FOLD && <button type="button" className="cht-btn" onClick={() => setAll(!all)}>{all ? '접기' : `${n - TABLE_FOLD}줄 더 보기`}</button>}
      </div>
    </div>
  );
}
