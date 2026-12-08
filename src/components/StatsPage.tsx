'use client';

// 통계(4-ST, ADM-STA) — 봇 하나 · 고른 기간의 숫자 카드 · 날짜별 막대 · 시나리오별 표. 고객이 한 말은 한 글자도 나오지 않는다.
import { Fragment, useState } from 'react';
import { go, gotoNode } from '@/lib/actions';
import { TYPES } from '@/lib/catalog';
import {
  BAR_PARTS, MAX_DAYS, PRESETS, STATS, barsOf, botStats, flowRows, loadStats, nodeRows, pct, presetOf, presetRange, rangeError, seoulToday, setRange, sortFlows,
  type Bar, type BotStats, type FlowRow, type FlowSort, type Range,
} from '@/lib/stats';
import { S, curBot } from '@/lib/store';
import type { NodeType } from '@/lib/types';
import { Icon } from './icons';
import { PageHead } from './PageHead';
import './stats.css';

const stamp = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return Number.isNaN(d.getTime()) ? '' : `${d.getUTCMonth() + 1}/${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

export function StatsPage() {
  const range = STATS.range;
  const data = botStats();
  const key = `${S.botId}|${range.from}|${range.to}`;
  const loading = STATS.loading === key;
  return (
    <div className="pg">
      <PageHead title="통계" group="운영" desc="고른 기간에 시작한 대화를 결과별 · 날짜별 · 시나리오별로 셉니다. 숫자와 시나리오 · 노드 이름만 보이고 고객이 한 말은 나오지 않습니다.">
        {data && <small className="st-at">마지막 집계: {stamp(data.generatedAt)}</small>}
        <button className="btn" disabled={loading} onClick={() => void loadStats()}>{loading ? '불러오는 중…' : '새로 고침'}</button>
      </PageHead>
      <RangePicker range={range} />
      {STATS.hidden ? <div className="notice warn"><Icon name="alert" /><span>{STATS.hidden}</span></div>
        : STATS.error ? <div className="notice warn"><Icon name="alert" /><span><b>통계를 불러오지 못했습니다.</b> {STATS.error}</span></div>
        : !data ? <div className="empty">불러오는 중…</div>
        : !data.totals.sessions ? <div className="empty">이 기간에 고객이 입력한 대화가 없습니다. 위에서 「최근 30일」이나 「최근 90일」로 기간을 넓혀 보세요.</div>
        : <StatsBody s={data} />}
      <HowCounted idle={data?.idleMin ?? 30} />
    </div>
  );
}

/* ── 기간 고르기 — 단추 넷 + 직접(시작일 · 끝일). 고른 기간은 주소에 남는다(?from=…&to=…) ── */
function RangePicker({ range }: { range: Range }) {
  const today = seoulToday();
  const preset = presetOf(range, today);
  const [custom, setCustom] = useState(preset === 'custom');
  const [draft, setDraft] = useState<Range>(range);
  const why = rangeError(draft, today);
  return (
    <div className="st-range rowline">
      <span className="seg" role="group" aria-label="기간">
        {PRESETS.map(([p, label]) => (
          <button key={p} type="button" aria-pressed={!custom && preset === p} onClick={() => { setCustom(false); const r = presetRange(p, today); setDraft(r); setRange(r); }}>{label}</button>
        ))}
        <button type="button" aria-pressed={custom || preset === 'custom'} onClick={() => { setCustom(true); setDraft(range); }}>직접</button>
      </span>
      {(custom || preset === 'custom') && (
        <form className="rowline" onSubmit={(e) => { e.preventDefault(); if (!why) setRange(draft); }}>
          <input className="ctl sm" type="date" aria-label="시작일" max={today} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <span aria-hidden="true">~</span>
          <input className="ctl sm" type="date" aria-label="끝일" max={today} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          <button className="btn sm" type="submit" disabled={!!why} aria-describedby={why ? 'st-range-why' : undefined}>보기</button>
          {why && <small id="st-range-why" className="tag-warn" role="status">{why}</small>}
        </form>
      )}
      <small className="help">{range.from} ~ {range.to} · 한국 시간 · 최대 {MAX_DAYS}일</small>
    </div>
  );
}

function StatsBody({ s }: { s: BotStats }) {
  const t = s.totals, stopped = t.stopped ?? 0;
  return (
    <>
      <div className="kpis st-kpis">
        <div className="metric"><small>대화</small><b>{t.sessions}</b><span>고객이 한 번이라도 입력한 대화</span></div>
        <div className="metric"><small>챗봇이 해결 <i className="stat ok">{pct(s.rates.solved)}</i></small><b>{t.done + t.doc + t.answered}</b><span>완료 {t.done} · 문서 {t.doc} · 간편 답변 {t.answered}</span></div>
        <div className="metric"><small>상담사 연결 <i className="stat">{pct(s.rates.handoff)}</i></small><b>{t.handoff}</b><span>시나리오 안에서 넘긴 것도 셈</span></div>
        <div className="metric"><small>중간에 멈춤 <i className="stat warn">{pct(s.rates.dropped)}</i></small><b>{t.waiting}</b><span>그만둠 {t.stops}번 · 진행 중 {t.inProgress}</span></div>
        <div className="metric"><small>못 알아들음 <i className="stat err">{pct(s.rates.missed)}</i></small><b className={t.missed ? 'bad' : undefined}>{t.missed}</b>
          <span>{stopped > 0 && `그만둔 대화 ${stopped} · `}{t.limited > 0 && `상한 안내 ${t.limited} · `}<button type="button" className="linkbtn" onClick={() => go('logs')}>못 알아들은 말 보기 →</button></span></div>
      </div>
      <DailyChart bars={barsOf(s.daily)} weekly={s.daily.length > 31} />
      <FlowTable s={s} />
    </>
  );
}

/* ── 날짜별 대화 막대 — 결과별로 쌓은 SVG. 막대에 포커스 · 마우스를 두면 그날 수, 아래 접힌 표에 같은 값 ── */
function DailyChart({ bars, weekly }: { bars: Bar[]; weekly: boolean }) {
  const [on, setOn] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.sessions));
  const W = 720, H = 180, pad = 24, gap = bars.length > 40 ? 2 : 6;
  const bw = (W - pad) / bars.length - gap;
  const cur = on === null ? null : bars[on];
  const said = (b: Bar) => `${b.label} 대화 ${b.sessions} — ${BAR_PARTS.map(([k, l]) => `${l} ${b[k]}`).join(' · ')}`;
  return (
    <div className="card">
      <h3>{weekly ? '주별 대화' : '날짜별 대화'} <span className="help">{weekly ? '기간이 31일을 넘어 7일씩 묶었습니다' : '하루 한 막대'}</span></h3>
      <div className="st-legend rowline" aria-hidden="true">{BAR_PARTS.map(([k, l, c]) => <span key={k}><i className={'st-sw ' + c} />{l}</span>)}</div>
      <p className="st-tip" aria-live="polite">{cur ? said(cur) : '막대에 마우스나 포커스를 두면 그 수를 보입니다.'}</p>
      <svg className="st-chart" viewBox={`0 0 ${W} ${H + 20}`} role="group" aria-label={weekly ? '주별 대화 막대' : '날짜별 대화 막대'}>
        <line x1={pad} y1={H} x2={W} y2={H} className="st-axis" />
        <text x={0} y={12} className="st-y">{max}</text>
        {bars.map((b, i) => {
          const x = pad + i * (bw + gap) + gap / 2;
          let y = H;
          return (
            <g key={b.from} tabIndex={0} role="img" aria-label={said(b)} className={on === i ? 'on' : undefined}
              onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <rect x={x} y={0} width={bw} height={H} className="st-hit" />
              {BAR_PARTS.map(([k, , c]) => {
                const h = (b[k] / max) * (H - 16);
                if (!h) return null;
                y -= h;
                return <rect key={k} x={x} y={y} width={bw} height={h} className={'st-part ' + c} />;
              })}
              {(bars.length <= 31 ? true : i % 2 === 0) && <text x={x + bw / 2} y={H + 14} className="st-x">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      <details><summary>막대 값을 표로 보기</summary>
        <div className="table-wrap"><table className="out">
          <thead><tr><th>{weekly ? '주' : '날짜'}</th><th className="num">대화</th>{BAR_PARTS.map(([k, l]) => <th key={k} className="num">{l}</th>)}</tr></thead>
          <tbody>{bars.map((b) => <tr key={b.from}><td>{b.label}</td><td className="num">{b.sessions}</td>{BAR_PARTS.map(([k]) => <td key={k} className="num">{b[k]}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
    </div>
  );
}

/* ── 시나리오별 표(M6) — 머리 칸으로 줄 세우기, 줄을 펼치면 이탈 노드 상위 10 ── */
const COLS: [FlowSort, string][] = [['name', '시나리오'], ['entered', '진입'], ['done', '완료(완료율)'], ['handoff', '상담사'], ['dropped', '멈춤'], ['stops', '그만둠']];
function FlowTable({ s }: { s: BotStats }) {
  const bot = curBot();
  const [by, setBy] = useState<FlowSort>('entered');
  const [asc, setAsc] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const rows = sortFlows(flowRows(s, bot), by, asc);
  const late = s.flowsSince && s.flowsSince > s.from;
  return (
    <div className="card">
      <h3>시나리오별 <span className="help">진입이 많은 순 · 머리 칸을 누르면 다시 줄 세움</span></h3>
      {late && <p className="help"><Icon name="info" /> 시나리오별 숫자는 {s.flowsSince}부터 셉니다. 그 앞의 대화는 위 숫자 카드 · 막대에만 들어 있습니다.</p>}
      {!rows.length ? <p className="empty">이 기간에 시작된 시나리오가 없습니다.</p> : (
        <div className="table-wrap"><table className="out st-flows">
          <thead><tr>
            <th aria-hidden="true" />
            {COLS.map(([k, l]) => (
              <th key={k} className={k === 'name' ? undefined : 'num'} aria-sort={by === k ? (asc ? 'ascending' : 'descending') : 'none'}>
                <button type="button" className="linkbtn" onClick={() => { if (by === k) setAsc(!asc); else { setBy(k); setAsc(k === 'name'); } }}>{l}{by === k ? (asc ? ' ▲' : ' ▼') : ''}</button>
              </th>
            ))}
          </tr></thead>
          <tbody>{rows.map((r) => {
            const isOpen = open.includes(r.flowId);
            return (
              <Fragment key={r.flowId}>
                <tr className={isOpen ? 'on' : undefined}>
                  <td>{r.nodes.length > 0 && (
                    <button type="button" className="linkbtn" aria-expanded={isOpen} aria-controls={`st-n-${r.flowId}`} aria-label={`「${r.name}」 이탈 노드 ${isOpen ? '접기' : '펼치기'}`}
                      onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.flowId) : [...open, r.flowId])}>{isOpen ? '▾' : '▸'}</button>
                  )}</td>
                  <td>{r.gone ? <small>{r.name}</small> : r.name}</td>
                  <td className="num">{r.entered}</td>
                  <td className="num">{r.done} <small>({pct(r.doneRate)})</small></td>
                  <td className="num">{r.handoff}</td>
                  <td className="num">{r.dropped}</td>
                  <td className="num">{r.stops}</td>
                </tr>
                {isOpen && <tr id={`st-n-${r.flowId}`} className="st-sub"><td /><td colSpan={6}><NodeTable f={r} /></td></tr>}
              </Fragment>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}

function NodeTable({ f }: { f: FlowRow }) {
  const rows = nodeRows(f, curBot());
  const open = (at: { flowId: string; nodeId: string }) => {
    if (S.route !== 'editor' || S.flowId !== at.flowId) go('editor', at.flowId);
    // 편집기가 그려지고 화면 맞춤이 끝난 뒤 그 노드로 옮긴다(찾기 창과 같은 방법)
    setTimeout(() => { if (S.route === 'editor' && S.flowId === at.flowId) gotoNode(at.nodeId); }, 120);
  };
  return (
    <table className="out">
      <caption className="help">이탈 노드 — 멈춤 · 그만둠이 많은 순 {rows.length}개(초안 기준 이름)</caption>
      <thead><tr><th>노드</th><th className="num">멈춤</th><th className="num">그만둠</th><th className="num">진입 대비</th></tr></thead>
      <tbody>{rows.map((n) => {
        const T = n.type ? TYPES[n.type as NodeType] : undefined;
        const name = n.path.join(' › ');
        return (
          <tr key={`${n.moduleId ?? ''}:${n.nodeId}`}>
            <td>{T && <span className={'ic st-ic cat-' + T.cat} title={T.label} aria-label={T.label}>{T.icon}</span>}
              {n.at ? <button type="button" className="linkbtn" onClick={() => open(n.at!)} title="편집기에서 이 노드 열기">{name}</button> : <small title="지금 초안에 없는 노드라 열 수 없습니다">{name}</small>}</td>
            <td className="num">{n.dropped}</td>
            <td className="num">{n.stops}</td>
            <td className="num">{pct(n.rate)}</td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/* ── 숫자를 세는 법 — 기획 2절 정의를 쉬운 말로 ── */
function HowCounted({ idle }: { idle: number }) {
  return (
    <details className="card st-how"><summary>숫자를 세는 법</summary>
      <ul className="help">
        <li><b>대화</b>: 고른 기간에 시작했고 고객이 한 번이라도 입력한 대화입니다. 테스트 창의 대화는 세지 않습니다. 날짜는 한국 시간 자정으로 나눕니다.</li>
        <li><b>챗봇이 해결</b>: 시나리오를 끝까지 마쳤거나(완료) 문서로 답했거나 간편 답변으로 끝난 대화입니다. 고객 평가가 없어 「끝까지 답을 줬다」로 셉니다. 대화의 마지막 상태로만 보므로, 중간에 못 알아들었다가 끝내 완료해도 해결로 세고, 문서 답이 실제로 맞았는지는 모릅니다.</li>
        <li><b>중간에 멈춤</b>: 폼 · 목록 · 보기에서 고객 답을 기다리다 {idle}분 넘게 입력이 없는 대화입니다. {idle}분이 안 됐으면 「진행 중」으로 따로 세고 비율에서 뺍니다. 카드 아래 <b>그만둠 N번</b>은 그만두는 말 · [나가기] · 다른 시나리오로 바뀜으로 단계를 멈춘 횟수라, 대화 결과(그만둔 대화 수)와 따로 셉니다.</li>
        <li><b>못 알아들음</b>: 챗봇이 말을 알아듣지 못한 채 끝난 대화입니다. 고객이 그만두는 말로 단계를 멈춘 채 끝난 대화는 여기에 넣지 않고 <b>그만둔 대화</b>(대화 기록의 「그만둠」)로 따로 셉니다. 고객이 스스로 멈춘 것이라, 답을 기다리다 {idle}분 넘게 입력이 없는 「중간에 멈춤」과도 다릅니다. 숫자는 못 알아들음 카드 아래에 적고, 날짜별 막대에서는 「그 밖」에 들어갑니다.</li>
        <li><b>비율</b>: 모두 (대화 − 진행 중)으로 나눕니다. 나눌 대화가 없으면 「—」로 보입니다. 비용 상한 안내로 끝난 대화는 숫자만 곁에 적습니다.</li>
        <li><b>시나리오별</b>: 시작 · 일반 시나리오마다 진입(시작된 대화) · 완료(끝 노드까지) · 상담사 · 멈춤 · 그만둠을 셉니다. 폼을 취소해 끝 노드로 끝난 흐름도 완료로 셉니다. 상담사로 넘긴 흐름은 완료가 아니라 상담사로 셉니다. 모듈 안에서 멈춘 노드는 「부른 시나리오 › 모듈 › 노드」로 보입니다. 이름은 지금 초안의 이름이고, 지운 것은 「(지운 시나리오)」 · 「(지운 노드)」로 보입니다.</li>
      </ul>
    </details>
  );
}
