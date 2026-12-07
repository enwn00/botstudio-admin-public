'use client';

// 차트 설정 창 — 왼쪽은 ① 데이터(원본 목록 변수 · 가로축 · 계열) ② 모양(선 · 막대 · 단위 · 점 수) ③ 문구(제목 · 설명 · 0건 · 불러오지 못함),
// 오른쪽은 실행 서비스가 원본 도구의 예시 응답으로 그린 고객 화면 미리보기. [편집 완료]는 노드에 넣고 닫기만 한다(서버 저장은 편집기의 [저장]).
import { allVars } from '@/lib/rules';
import { CHART_COLORS, CHART_COLOR_LABELS, CHART_EMPTY_TEXT, CHART_FAIL_TEXT, CHART_KINDS, CHART_KIND_LABELS, CHART_LIMITS, chartCfgErrors, chartPublishErrors, chartSpec } from '@/lib/chart';
import { CM, callChartSample, cancelChartEdit, chartColumns, chartPreview, chartSummaryOf, chartWarnings, commitChartEdit, scheduleChartPreview, setChartDraft, setChartSource, toolOfChartSource } from '@/lib/chartEdit';
import { curFlow, emit } from '@/lib/store';
import type { Cfg } from '@/lib/types';
import SettingsModal, { PreviewPane } from './SettingsModal';

type Raw = Record<string, unknown>;

export default function ChartModal() {
  const c = CM.draft, f = curFlow();
  if (!f) return null;
  const T = `「${CM.title}」`;
  const spec = chartSpec(c);
  const errors = chartCfgErrors(c, T);
  const missing = chartPublishErrors(c, T);
  const lists = Object.values(allVars(f)).filter((v) => v.type === 'list');
  const cols = chartColumns();
  const part = spec.source ? toolOfChartSource(spec.source) : undefined;
  const warns = chartWarnings();
  const raw = (Array.isArray(c.series) ? c.series : []) as Raw[];
  const setSeries = (fn: (rows: Raw[]) => void) => setChartDraft((d) => { const rows = (Array.isArray(d.series) ? d.series : []) as Raw[]; fn(rows); d.series = rows; });
  const why = chartPreview.state.trace.filter((t) => t.kind === '차트').map((t) => t.text).join(' · ');
  const colSelect = (value: string, onPick: (v: string) => void, label: string) => (
    cols.length
      ? <select className="ctl sm" aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}><option value="">(칸 고르기)</option>{cols.map(([k, l]) => <option key={k} value={k}>{l === k ? k : `${l} (${k})`}</option>)}{value && !cols.some(([k]) => k === value) && <option value={value}>{value}</option>}</select>
      : <input className="ctl sm mono" aria-label={label} placeholder="칸 이름(영문)" value={value} onChange={(e) => onPick(e.target.value)} />
  );
  const text = (key: keyof Cfg & string, label: string, max: number, help = '', area = false) => (
    <label className="f">{label}
      {area
        ? <textarea className="ctl" rows={2} maxLength={max + 20} value={String(c[key] ?? '')} onChange={(e) => setChartDraft((d) => { d[key] = e.target.value; })} />
        : <input className="ctl sm" maxLength={max + 20} value={String(c[key] ?? '')} onChange={(e) => setChartDraft((d) => { d[key] = e.target.value; })} />}
      {help && <span className="help">{help}</span>}
    </label>
  );

  return (
    <SettingsModal title={`차트 설정 · ${CM.title}`} summary={chartSummaryOf(c)} onCancel={cancelChartEdit} onDone={commitChartEdit} saved={c} limitBytes={CHART_LIMITS.cfgBytes} errors={errors}
      onImport={(cfg) => (!('series' in cfg) && !('x' in cfg) ? '차트 설정 창에서 복사한 설정이 아닙니다(가로축 · 계열이 없음).' : (setChartDraft((d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, cfg); }, 0), null))}
      preview={<PreviewPane state={chartPreview.state} empty={spec.source ? '가로축과 계열을 고르면 여기에 고객 화면이 보입니다.' : '원본 목록 변수를 고르면 그 도구의 예시 응답으로 미리 봅니다.'}
        note={<>{why && <><br />실행 기록: {why}</>}</>} />}>

      <section className="lm-sec" aria-labelledby="cm-s1">
        <h3 id="cm-s1"><span className="no">1</span>데이터</h3>
        <label className="f">원본 목록 변수 — 도구가 받은 목록
          <select className="ctl sm" value={spec.source} onChange={(e) => setChartSource(e.target.value)}>
            <option value="">(고르세요)</option>
            {lists.map((v) => <option key={v.key} value={v.key}>{v.label} ({v.key})</option>)}
            {spec.source && !lists.some((v) => v.key === spec.source) && <option value={spec.source}>{spec.source} (이 흐름에서 만들지 않음)</option>}
          </select>
          <span className="help">앞에 「도구 호출」 노드를 두고 그 도구의 목록 출력을 고릅니다. 직접 적은 숫자를 보이려면 메시지 노드를 쓰세요. 예시 API 도구 「예시 · 일별 주문 수」로 시험해 볼 수 있습니다.</span>
        </label>
        {spec.source && (
          <div className="lm-sub">
            <div className="seg" role="group" aria-label="미리보기 데이터">
              {([['tool', part ? `도구 예시 응답(${part.name})` : '도구 예시 응답'], ['json', 'JSON 붙여 넣기']] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={CM.sample.mode === k} onClick={() => { CM.sample.mode = k; emit(); scheduleChartPreview(0); }}>{label}</button>
              ))}
            </div>
            {CM.sample.mode === 'tool'
              ? <div className="lm-inline"><button type="button" className="btn xs" disabled={!part} onClick={() => void callChartSample()}>다시 부르기</button>{CM.sample.msg && <span className="help" role="status">{CM.sample.msg}</span>}</div>
              : <textarea className="ctl mono" rows={4} aria-label="미리보기 항목 JSON" placeholder='[{"day":"12/1","orders":"120"}]' value={CM.sample.json} onChange={(e) => { CM.sample.json = e.target.value; emit(); scheduleChartPreview(); }} />}
            <span className="help">미리보기 데이터는 저장하지 않습니다.</span>
          </div>
        )}
        <label className="f">가로축 칸 — 날짜 · 이름 같은 글
          {colSelect(spec.x, (v) => setChartDraft((d) => { d.x = v; }), '가로축 칸')}
        </label>
        <div className="f">
          <span>계열 — 세로축 숫자 칸(1~{CHART_LIMITS.series}개)</span>
          {raw.map((s, i) => (
            <div key={i} className="lm-inline">
              {colSelect(String(s.field ?? ''), (v) => setSeries((rows) => { rows[i].field = v; if (!rows[i].label) rows[i].label = cols.find(([k]) => k === v)?.[1] ?? v; }), `${i + 1}번째 계열 칸`)}
              <input className="ctl sm" aria-label={`${i + 1}번째 계열 표시명`} placeholder="표시명" maxLength={CHART_LIMITS.label + 5} value={String(s.label ?? '')} onChange={(e) => setSeries((rows) => { rows[i].label = e.target.value; })} />
              <select className="ctl sm" aria-label={`${i + 1}번째 계열 색`} value={String(s.color ?? spec.series[i]?.color ?? '')} onChange={(e) => setSeries((rows) => { rows[i].color = e.target.value; })}>
                {CHART_COLORS.map((k) => <option key={k} value={k}>{CHART_COLOR_LABELS[k]}</option>)}
              </select>
              <div className="mini-btns"><button type="button" aria-label={`${i + 1}번째 계열 지우기`} onClick={() => setSeries((rows) => { rows.splice(i, 1); })}>×</button></div>
            </div>
          ))}
          {raw.length < CHART_LIMITS.series && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => setSeries((rows) => { rows.push({ field: '', label: '', color: CHART_COLORS.find((k) => !rows.some((r) => r.color === k)) ?? 'blue' }); })}>+ 계열 넣기</button>}
          <span className="help">값은 1234 · 1,234 · -3.5 꼴만 숫자로 읽습니다. 못 읽은 값은 그 점만 비우고(표에는 「—」), 모두 못 읽으면 「불러오지 못함」 출구로 갑니다.</span>
        </div>
        {warns.length > 0 && <ul className="fm-errs" role="status">{warns.map((w) => <li key={w}>{w}</li>)}</ul>}
      </section>

      <section className="lm-sec" aria-labelledby="cm-s2">
        <h3 id="cm-s2"><span className="no">2</span>모양</h3>
        <div className="seg" role="group" aria-label="차트 모양">
          {CHART_KINDS.map((k) => <button key={k} type="button" aria-pressed={spec.kind === k} onClick={() => setChartDraft((d) => { d.kind = k; }, 0)}>{CHART_KIND_LABELS[k]}</button>)}
        </div>
        <div className="lm-inline">
          {text('unit', '단위(값 뒤에 붙일 글)', CHART_LIMITS.unit, '「건」 · 「원」')}
          <label className="f">그릴 점 수(앞에서부터)
            <input className="ctl sm" type="number" min={1} max={CHART_LIMITS.points} value={c.max === undefined || c.max === null ? '' : Number(c.max)} placeholder={String(CHART_LIMITS.defaultPoints)}
              onChange={(e) => setChartDraft((d) => { if (e.target.value === '') delete d.max; else d.max = Math.trunc(Number(e.target.value)); })} />
            <span className="help">1~{CHART_LIMITS.points}, 비우면 {CHART_LIMITS.defaultPoints}</span>
          </label>
        </div>
        <p className="help">고객 화면에는 차트 아래 한 줄 요약(가장 많은 · 가장 적은 값)과 [표로 보기]가 늘 함께 보이고, 화면 읽기 도구는 요약과 표를 읽습니다.</p>
      </section>

      <section className="lm-sec" aria-labelledby="cm-s3">
        <h3 id="cm-s3"><span className="no">3</span>문구</h3>
        {text('title', `제목(${CHART_LIMITS.title}자까지)`, CHART_LIMITS.title, '{변수}를 넣을 수 있습니다')}
        {text('desc', `설명(${CHART_LIMITS.desc}자까지)`, CHART_LIMITS.desc, '', true)}
        {text('emptyText', '0건일 때 문구', CHART_LIMITS.text, `비우면 「${CHART_EMPTY_TEXT}」`)}
        {text('failText', '불러오지 못했을 때 문구', CHART_LIMITS.text, `비우면 「${CHART_FAIL_TEXT}」`)}
      </section>
      {missing.length > 0 && <p className="help" role="status">공개 전에 할 것: {missing.map((m) => m.replace(`${T}: `, '')).join(' · ')}</p>}
    </SettingsModal>
  );
}
