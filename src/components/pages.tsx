'use client';

import { useRef, useState } from 'react';
import { addExample, archiveFlow, copyFlow, deleteFlow, go, guardDoc, registerAllContexts, openReset, registerContext, runEval, saveTools, switchBot, toggleFlow, untrainedCount } from '@/lib/actions';
import { BASIC_PARTS, PARTS, SAMPLE_TOOLS, toolPart } from '@/lib/catalog';
import { sameAsLive, startIntent, startOf, versionLabel } from '@/lib/graph';
import { CONV, OUTCOME_LABEL, conversationStats, conversations, loadConversations, openConversation, shortTime } from '@/lib/conversations';
import { KNOW, closeDoc, deleteDoc, draftChanged, knowledgeDocs, openDoc, openedDoc, probe, probeMode, publishDoc, saveDoc, uploadDoc } from '@/lib/knowledge';
import { KIND_NAME, KIND_WHEN, isBasicFlow, isModule, kindLabel, kindTone } from '@/lib/labels';
import { LIVE_CHANNELS, channelLabel, chatUrl } from '@/lib/links';
import type { ViewMessage } from '@/lib/preview';
import { CX, askDeleteContext, cancelDeleteContext, contextUsage, deleteContext, loadContextUsage } from '@/lib/contextsEdit';
import { SYS_VARS, botVarUsage, errCount, isRegistered, moduleUsers, warnCount } from '@/lib/rules';
import { ED, S, curBot, emit } from '@/lib/store';
import { openVersions } from '@/lib/versions';
import type { ApiTool, Flow } from '@/lib/types';
import { eulreul } from '@/lib/josa';
import { Icon } from './icons';
import { ListView } from './rich/ListView';
import { WebView } from './rich/WebView';
import { ChartView } from './rich/ChartView';
import { ReleaseLine } from './ReleaseLine';
import { RegressionPanel } from './Regression';
import { KnowledgeSourceLine, KnowledgeUrlButton, KnowledgeUrlForm, SourceChip } from './KnowledgeImport';
import { EntitiesPage, IntentsPage } from './NluPages';
import FlowMapPage from './FlowMap';
import { PageHead } from './PageHead';
import SkinPage from './SkinPage';
import { StatsPage } from './StatsPage';
import { STATS, pct, presetRange, recentStats } from '@/lib/stats';

export function Page() {
  switch (S.route) {
    case 'bots': return <BotsPage />;
    case 'skin': return <SkinPage />;
    case 'flows': return <FlowsPage />;
    case 'flowmap': return <FlowMapPage />;
    case 'intents': return <IntentsPage />;
    case 'entities': return <EntitiesPage />;
    case 'contexts': return <VariablesPage />;
    case 'parts': return <ToolsPage />;
    case 'knowledge': return <KnowledgePage />;
    case 'release': return <ReleasePage />;
    case 'stats': return <StatsPage />;
    case 'logs': return <LogsPage />;
    default: return <HomePage />;
  }
}

const openNewFlow = () => { S.modal = { kind: 'newflow', how: 'blank' }; emit(); };
const openNewBot = () => { S.modal = { kind: 'newbot', how: 'blank', ch: ['웹 채팅'] }; emit(); };
const kindChip = (f: Flow) => <span className={'chip' + kindTone(f.kind)}>{kindLabel(f.kind)}</span>;
/** 운영 버전과 초안이 다른 흐름 — 공개해야 고객에게 보인다 */
const unpublished = (f: Flow) => !sameAsLive(f);

/* ── 봇 목록 ── */
function BotsPage() {
  return (
    <div className="pg">
      <PageHead title="봇 목록" inBot={false} desc="봇을 고르면 그 봇의 홈으로 들어갑니다. 시나리오 · 인텐트 · 변수 · 스킨은 봇마다 따로 있습니다.">
        <button className="btn pri" onClick={openNewBot}><Icon name="plus" size={16} />새 봇 만들기</button>
      </PageHead>
      <p className="count">총 <b>{S.bots.length}</b>개</p>
      <div className="grid3">
        {S.bots.map((b) => {
          const live = b.flows.filter((f) => f.live).length, errs = b.flows.reduce((a, f) => a + errCount(f, b), 0);
          return (
            <div key={b.id} className="botcard">
              <header><div><h3>{b.name}</h3><p>{b.desc || '설명 없음'}</p></div>{b.id === S.botId && <span className="chip brand">지금 봇</span>}</header>
              <div className="meta">{b.channels.map((c) => <span key={c} className={'chip' + (LIVE_CHANNELS.includes(c) ? '' : ' dim')} title={LIVE_CHANNELS.includes(c) ? undefined : '봇에 적어 둔 채널입니다. 지금은 웹 채팅만 연동되어 있습니다'}>{channelLabel(c)}</span>)}</div>
              <p>시나리오 {b.flows.length}개 · 공개 {live}개{errs > 0 && <> · <span className="tag-err">오류 {errs}건</span></>}</p>
              <div className="acts">
                <button className="btn pri" onClick={() => { switchBot(b.id); go('home'); }}>열기</button>
                <button className="btn" onClick={() => { switchBot(b.id); go('flows'); }}>시나리오</button>
                <a className="btn ghost" href={chatUrl(b.id)} target="_blank" rel="noreferrer"><Icon name="external" size={16} />챗봇 페이지</a>
              </div>
            </div>
          );
        })}
        <button className="botcard add" onClick={openNewBot}><Icon name="plus" size={22} />새 봇 만들기</button>
      </div>
      {/* 로컬 개발 환경에서만 — 운영자가 쓰는 단추가 아니라서 목록 아래 작게 둔다 */}
      {S.resettable && <p className="devline"><span className="chip">개발용</span> <button className="btn xs ghost" onClick={() => void openReset()} title="예시 봇만 처음 데이터로 되돌립니다(다른 봇은 남습니다)">예시 봇을 처음 데이터로 되돌리기</button></p>}
    </div>
  );
}

/** 릴리스가 대화 실행 서비스에 반영됐는지 한 줄로. 못 보낸 것이 있으면 이유와 [다시 보내기]를 보여 준다. */
/* ── 대시보드 ── */
/** 홈 숫자 카드의 상태 배지 — 실제 값으로만 정한다 */
function Badge({ on, yes, no, bad }: { on: boolean; yes: string; no: string; bad?: boolean }) {
  return <em className={'stat ' + (on ? (bad ? 'err' : 'warn') : 'ok')}>{on ? yes : no}</em>;
}

function HomePage() {
  const bot = curBot();
  const issues = bot.flows.filter((f) => !f.archived).map((f) => ({ f, e: errCount(f, bot), w: warnCount(f, bot) })).filter((x) => x.e || x.w);
  const errs = issues.reduce((a, x) => a + x.e, 0), warns = issues.reduce((a, x) => a + x.w, 0);
  const live = bot.flows.filter((f) => f.live && f.active).length, waiting = bot.flows.filter((f) => !f.archived && unpublished(f)).length;
  const examples = bot.intents.reduce((a, i) => a + i.examples.length, 0), pending = untrainedCount(bot.intents);
  return (
    <div className="pg">
      <PageHead title={bot.name} desc={<>{bot.desc || '설명 없음'} · 채널 {bot.channels.map(channelLabel).join(', ')}</>}>
        <button className="btn" onClick={() => go('flows')}>시나리오 목록</button>
        <button className="btn pri" onClick={() => { go('flows'); openNewFlow(); }}><Icon name="plus" size={16} />새 시나리오</button>
      </PageHead>
      <div className="kpis">
        <button type="button" className="metric" onClick={() => go('flows')}><small>시나리오 · 모듈</small><b>{bot.flows.filter((f) => !f.archived).length}</b><span>공개되어 쓰이는 것 {live}개</span></button>
        <button type="button" className="metric" onClick={() => go('release')}><small>공개를 기다리는 변경 <Badge on={waiting > 0} yes="공개 필요" no="최신" /></small><b>{waiting}</b><span>초안이 운영 버전과 다른 시나리오</span></button>
        <button type="button" className="metric" onClick={() => go('flows')}><small>고쳐야 하는 오류 <Badge on={errs > 0} yes="확인 필요" no="정상" bad /></small><b className={errs ? 'bad' : undefined}>{errs}</b><span>확인해 볼 곳 {warns}건</span></button>
        <button type="button" className="metric" onClick={() => go('intents')}><small>인텐트 <Badge on={pending > 0} yes="학습 필요" no="학습됨" /></small><b>{bot.intents.length}</b><span>예시 문장 {examples}개{pending > 0 && ` · 학습 전 ${pending}개`}</span></button>
      </div>
      <RecentTalks />
      <div className="grid2">
        <div className="card">
          <h3>손볼 곳 <span className="chip">{issues.length}</span></h3>
          {issues.length ? (
            <table className="out"><thead><tr><th>시나리오</th><th className="num">오류</th><th className="num">확인</th><th /></tr></thead><tbody>
              {issues.map((x) => <tr key={x.f.id}><td><b>{x.f.name}</b> <small>{versionLabel(x.f).text}</small></td><td className="num">{x.e ? <span className="tag-err">{x.e}</span> : '0'}</td><td className="num">{x.w}</td><td className="num"><button className="btn xs" onClick={() => go('editor', x.f.id)}>열기</button></td></tr>)}
            </tbody></table>
          ) : <p>손볼 곳이 없습니다.</p>}
        </div>
        <div className="card">
          <h3>챗봇 페이지</h3>
          <p>고객이 보는 화면입니다. <b>공개한 버전</b>과 저장한 스킨 · 인트로로 열립니다.</p>
          <div className="rowline">
            <a className="btn" href={chatUrl(bot.id)} target="_blank" rel="noreferrer"><Icon name="external" size={16} />챗봇 페이지 열기</a>
            <button className="btn ghost" onClick={() => go('skin')}>스킨 · 인트로 고치기</button>
          </div>
          <ReleaseLine />
          <h3 style={{ marginTop: 8 }}>최근 공개</h3>
          {bot.history.length ? <ul>{bot.history.slice(0, 5).map((h, i) => <li key={i}><b>{h.flow} v{h.ver}</b> · {h.at}<br />{h.memo || '메모 없음'}</li>)}</ul> : <p>공개 이력이 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}

/* ── 시나리오 목록 ── */
const FLOW_FILTERS = ['전체', '시나리오', '모듈', '기본 흐름', '문제 있음', '보관'];

function FlowsPage() {
  const bot = curBot(), q = S.flowSearch.trim();
  // 보관한 것은 「보관」에서만 보인다
  let flows = bot.flows.filter((f) => (S.flowFilter === '보관') === !!f.archived && (!q || f.name.includes(q) || startIntent(f).includes(q)));
  if (S.flowFilter === '시나리오') flows = flows.filter((f) => f.kind === '일반');
  if (S.flowFilter === '모듈') flows = flows.filter((f) => isModule(f.kind));
  if (S.flowFilter === '기본 흐름') flows = flows.filter((f) => isBasicFlow(f.kind));
  if (S.flowFilter === '문제 있음') flows = flows.filter((f) => errCount(f, bot) || warnCount(f, bot));
  return (
    <div className="pg">
      <PageHead title="시나리오" group="만들기" desc={<><b>시나리오</b>는 인텐트로 시작하는 대화 흐름입니다. <b>모듈</b>은 여러 시나리오가 불러 쓰는 흐름(본인 확인 등)이고, <b>기본 흐름</b>(시작 인사 · 못 알아들었을 때 · 상담사 연결)은 봇이 정해진 때 부릅니다. 모듈 없이 시나리오만으로도 흐름을 만들 수 있습니다.</>}>
        <button className="btn pri" onClick={openNewFlow}><Icon name="plus" size={16} />새 시나리오</button>
      </PageHead>
      <div className="pg-tools">
        <input className="ctl" style={{ maxWidth: 300 }} placeholder="이름 · 인텐트로 찾기" value={S.flowSearch} onChange={(e) => { S.flowSearch = e.target.value; emit(); }} aria-label="시나리오 찾기" />
        <div className="seg">{FLOW_FILTERS.map((x) => <button key={x} type="button" aria-pressed={S.flowFilter === x} onClick={() => { S.flowFilter = x; emit(); }}>{x}</button>)}</div>
        <span className="sp" />
        <p className="count">총 <b>{flows.length}</b>개</p>
      </div>
      <div className="table-wrap"><table className="out">
        <thead><tr><th>이름</th><th>시작 조건</th><th className="num">노드</th><th>상태</th><th>수정</th><th>사용</th><th /></tr></thead>
        <tbody>
          {flows.length ? flows.map((f) => {
            const v = versionLabel(f), e = errCount(f, bot), w = warnCount(f, bot), st = startOf(f.graph), basic = isBasicFlow(f.kind), mod = isModule(f.kind);
            const users = mod ? moduleUsers(bot, f.id) : [];
            const locked = basic ? '기본 흐름은 지우거나 보관할 수 없습니다' : users.length ? `이 모듈을 부르는 시나리오가 있습니다: ${users.map((x) => x.name).join(', ')}` : undefined;
            return (
              <tr key={f.id}>
                <td><span className="rowline"><button className="linkbtn" onClick={() => go('editor', f.id)}>{f.name}</button>{kindChip(f)}</span></td>
                <td>{mod ? (users.length ? `부르는 곳: ${users.map((x) => x.name).join(', ')}` : <small>아직 부르는 곳 없음</small>) : basic ? (st?.cfg.event || KIND_WHEN[f.kind]) : (st?.cfg.intent ? `인텐트 「${st.cfg.intent}」` : <span className="tag-err">인텐트 없음</span>)}</td>
                <td className="num">{f.graph.nodes.length}</td>
                <td><span className="rowline"><span className={'chip ' + v.tone}>{v.text}</span>{f.dirty && <span className="chip warn">저장 안 됨</span>}{e > 0 && <span className="chip err">오류 {e}</span>}{w > 0 && <span className="chip">확인 {w}</span>}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}><small>{f.updated}</small></td>
                <td>{f.archived ? <span className="chip">보관</span> : mod ? <small title="모듈은 부르는 시나리오가 켜져 있으면 함께 쓰입니다">—</small> : <label className="switch" title="꺼 두면 시작 조건이 와도 이 시나리오를 쓰지 않습니다"><input type="checkbox" checked={f.active} onChange={(ev) => void toggleFlow(f.id, ev.target.checked)} aria-label={`${f.name} 사용`} /><span /></label>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {S.confirmDel === f.id ? <><span className="help">{f.live ? '운영 중이라 고객 대화에서도 빠집니다. ' : ''}되돌릴 수 없습니다(그대로 두려면 [보관]). 지울까요?</span> <button className="btn xs danger" onClick={() => void deleteFlow(f.id)}>지우기</button> <button className="btn xs" onClick={() => { S.confirmDel = null; emit(); }}>취소</button></>
                    : <><button className="btn xs" onClick={() => go('editor', f.id)}>편집</button> <button className="btn xs" onClick={() => { go('editor', f.id); ED.tab = 'test'; emit(); }}>테스트</button> <button className="btn xs" onClick={() => void copyFlow(f.id)}>복사</button> {f.archived ? <button className="btn xs" onClick={() => void archiveFlow(f.id, false)}>복원</button> : <button className="btn xs ghost" disabled={!!locked} title={locked ?? '목록에서 빼고 꺼 둡니다. 「보관」에서 복원할 수 있습니다'} onClick={() => void archiveFlow(f.id, true)}>보관</button>} <button className="btn xs ghost" disabled={!!locked} title={locked} onClick={() => { S.confirmDel = f.id; emit(); }}>삭제</button></>}
                </td>
              </tr>
            );
          }) : <tr><td colSpan={7}><div className="empty">{S.flowFilter === '보관' ? '보관한 시나리오가 없습니다.' : '맞는 시나리오가 없습니다.'}</div></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

/* ── 변수 ── */
function VariablesPage() {
  const bot = curBot(), use = botVarUsage(bot), usage = contextUsage();
  const unused = bot.contexts.filter((c) => usage?.[c.name] && !usage[c.name].used).length;
  const unreg = Object.keys(use).filter((k) => !isRegistered(bot, k) && use[k].made.length);
  return (
    <div className="pg">
      <PageHead title="변수" group="언어 이해" desc="대화하는 동안 기억하는 값입니다. 노드가 만든 출력은 자동으로 변수가 되고, 여기에 등록하면 설명과 묶음을 붙여 다른 시나리오에서도 고를 수 있습니다." />
      {unreg.length > 0 && (
        <div className="card" style={{ background: 'var(--warn-bg)', borderColor: 'transparent' }}>
          <h3>등록 안 된 이름 <span className="chip warn">{unreg.length}</span></h3>
          <p>시나리오가 만들지만 아직 등록하지 않은 이름입니다. 편집기에서 저장할 때도 함께 등록합니다.</p>
          <div className="rowline">{unreg.map((k) => <button key={k} className="btn xs" onClick={() => registerContext(k)}>{k} 등록</button>)}<button className="btn xs pri" onClick={registerAllContexts}>모두 등록</button></div>
        </div>
      )}
      <p className="count">총 <b>{SYS_VARS.length + bot.contexts.length}</b>개 <span className="help">· 시스템 {SYS_VARS.length}개 포함{usage ? ` · 쓰지 않는 변수 ${unused}개` : ''}</span>
        <button className="btn xs" style={{ marginLeft: 8 }} disabled={CX.loading === bot.id} onClick={() => void loadContextUsage()}>{CX.loading === bot.id ? '쓰는 곳 확인 중…' : '쓰는 곳 다시 확인'}</button></p>
      {CX.error[bot.id] && <p className="tag-err" role="alert">쓰는 곳을 확인하지 못했습니다: {CX.error[bot.id]} — 확인하기 전에는 지울 수 없습니다.</p>}
      <p className="help">쓰는 곳은 서버가 모든 시나리오 · 설정에서 찾습니다. 글 속에 같은 낱말만 있어도 「쓰는 곳 있음」으로 보아 지우지 않습니다.</p>
      <div className="table-wrap"><table className="out">
        <thead><tr><th>이름</th><th style={{ minWidth: '8em' }}>설명</th><th>묶음</th><th>만드는 곳</th><th>쓰는 곳</th><th>정리</th></tr></thead>
        <tbody>
          {SYS_VARS.map((v) => <tr key={v.key}><td><code>{v.key}</code></td><td>{v.label}</td><td><span className="chip info">시스템</span></td><td><small>봇이 채움</small></td><td><small>{(use[v.key]?.used || []).join(', ') || '-'}</small></td><td /></tr>)}
          {bot.contexts.map((c) => {
            const u = use[c.name] || { made: [], used: [] }, sv = usage?.[c.name];
            // 쓰는 곳은 서버 판정을 먼저 보인다(다른 봇 설정 · 글 속 낱말까지 본다). 받기 전에는 편집기에서 센 것
            const where = sv ? sv.where : u.used;
            return (
              <tr key={c.name}>
                <td><code>{c.name}</code></td><td>{c.desc}</td><td><span className="chip">{c.group}</span></td>
                <td><small>{u.made.join(', ') || '-'}</small></td>
                <td><small>{where.join(', ') || (sv?.used ? '쓰는 곳 있음' : '-')}</small></td>
                <td>
                  {!sv ? <small className="help">{CX.loading === bot.id ? '확인 중' : '-'}</small>
                    : sv.used ? <span className="chip">쓰는 중</span>
                    : CX.busy === c.name ? <small className="help">지우는 중…</small>
                    : CX.confirm === c.name ? <span className="rowline"><span className="help">「{c.name}」{eulreul(c.name)} 지울까요?</span><button className="btn xs danger" onClick={() => void deleteContext(c.name)}>지우기</button><button className="btn xs" onClick={cancelDeleteContext}>취소</button></span>
                    : <button className="btn xs ghost" onClick={() => askDeleteContext(c.name)} aria-label={`${c.name} 변수 지우기`}>지우기</button>}
                  {CX.failed[c.name] && <p className="tag-err" role="alert" style={{ fontWeight: 500 }}>{CX.failed[c.name]}</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

/* ── API 도구 ── */
const blankTool = (): ApiTool => ({ id: '', name: '', desc: '', method: 'GET', url: 'http://', body: '', inputs: [{ label: '', req: true }], outputs: [{ key: '', label: '', type: 'text', path: '' }] });

function ToolsPage() {
  const view = S.partsView, cls = ['ok', 'warn', 'err'];
  const tools = curBot().tools || [];
  const [edit, setEdit] = useState<{ index: number; tool: ApiTool } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (next: ApiTool[]) => {
    setBusy(true); setErr('');
    const problem = await saveTools(next);
    setBusy(false);
    if (problem) setErr(problem); else setEdit(null);
  };
  return (
    <div className="pg">
      <PageHead title="API 도구" group="만들기" desc={<>바깥 시스템의 API를 <b>업무 이름</b>으로 한 번 감싼 것입니다. 주소 · 입력 · 응답에서 꺼낼 값을 여기서 등록하면, 시나리오의 「도구 호출」 노드에서 고르고 잇기만 합니다.</>}>
        <div className="seg">{([['planner', '기획자로 보기'], ['dev', '개발자로 보기']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { S.partsView = k; emit(); }}>{l}</button>)}</div>
      </PageHead>
      <div className="rowline" style={{ justifyContent: 'space-between' }}>
        <p className="count">등록 <b>{tools.length}</b>개 · 예시 <b>{PARTS.length}</b>개 <span className="help">· 등록 도구는 실제로 부르고(실행 서비스가 허용한 호스트만), 예시 도구는 정해진 값을 돌려줍니다</span></p>
        <button className="btn pri" type="button" disabled={!!edit} onClick={() => { setErr(''); setEdit({ index: -1, tool: blankTool() }); }}>새 API 도구</button>
      </div>
      {edit && <ToolEditor key={edit.index} value={edit.tool} busy={busy} error={err} onCancel={() => { setEdit(null); setErr(''); }}
        onSave={(t) => void save(edit.index < 0 ? [...tools, t] : tools.map((x, i) => (i === edit.index ? t : x)))} />}
      <div className="grid3">
        {tools.map((t, i) => {
          const p = toolPart(t);
          return (
            <div key={t.id} className="card">
              <h3><span className="chip brand">등록</span>{t.name}</h3>{t.desc && <p>{t.desc}</p>}
              {t.raw && <p className="help">이 도구에는 고객이 적은 값이 그대로 전달됩니다(원본 보내기).</p>}
              {!!t.headers?.length && <p className="help">요청 헤더 {t.headers.map((h) => h.name).join(', ')}(값은 잠가 두어 다시 보이지 않습니다)</p>}
              <p><b>입력</b> {p.inputs.map((x) => x.label + (x.req ? '(필수)' : '')).join(', ') || '없음'}</p>
              <p><b>출력</b> {t.outputs.map((o, j) => <span key={o.key}>{j > 0 && ', '}{o.label}{o.type === 'list' ? '(목록)' : ''}{view === 'dev' && <> <code>{o.key}</code></>}</span>)}</p>
              <div className="rowline" style={{ gap: 6 }}>{p.results.map((r, j) => <span key={r} className={'chip ' + cls[Math.min(j, 2)]}>{r}</span>)}</div>
              {view === 'dev' && <div className="card flat">{p.dev.map((d) => <code key={d}>{d}</code>)}</div>}
              <div className="rowline" style={{ gap: 6 }}>
                <button className="btn xs" type="button" disabled={!!edit} onClick={() => { setErr(''); setEdit({ index: i, tool: structuredClone(t) }); }}>고치기</button>
                <button className="btn xs" type="button" disabled={!!edit || busy} onClick={() => { if (confirm(`「${t.name}」 도구를 지울까요? 이 도구를 쓰는 시나리오는 다시 공개할 수 없게 됩니다. 되돌릴 수 없습니다.`)) void save(tools.filter((_, j) => j !== i)); }}>지우기</button>
              </div>
            </div>
          );
        })}
        {SAMPLE_TOOLS.filter((t) => !tools.some((o) => o.id === t.id)).map((t) => (
          <div key={t.id} className="card">
            <h3><span className="chip">예시 API</span>{t.name}</h3><p>{t.desc}</p>
            <p><b>입력</b> {t.inputs.map((x) => x.label + (x.req ? '(필수)' : '')).join(', ')}</p>
            <p><b>출력</b> {t.outputs.map((o, j) => <span key={o.key}>{j > 0 && ', '}{o.label}{view === 'dev' && <> <code>{o.key}</code></>}</span>)}</p>
            {view === 'dev' && <div className="card flat"><p className="help">바깥으로 나가지 않는 흉내 응답 — 입력 폼의 제출 시 검증 · 도구 노드에서 그대로 써 볼 수 있습니다</p>{toolPart(t).dev.map((d) => <code key={d}>{d}</code>)}</div>}
          </div>
        ))}
        {PARTS.map((p) => (
          <div key={p.id} className="card">
            <h3><span className="chip">예시</span>{p.name}</h3><p>{p.desc}</p>
            <p><b>입력</b> {p.inputs.map((i) => i.label + (i.req ? '(필수)' : '')).join(', ')}</p>
            <p><b>출력</b> {p.outputs.map((o, i) => <span key={o.key}>{i > 0 && ', '}{o.label}{view === 'dev' && <> <code>{o.key}</code></>}</span>)}</p>
            <div className="rowline" style={{ gap: 6 }}>{p.results.map((r, i) => <span key={r} className={'chip ' + cls[Math.min(i, 2)]}>{r}</span>)}</div>
            {view === 'dev' && <div className="card flat"><p className="help">예시 도구 · 정해진 값을 돌려줍니다(실제 API 연결 전)</p>{p.dev.map((d) => <code key={d}>{d}</code>)}</div>}
          </div>
        ))}
        {BASIC_PARTS.map((p) => (
          <div key={p.name} className="card">
            <h3><span className="chip info">{p.kind}</span>{p.name}</h3><p>{p.desc}</p>
            {view === 'dev' && <div className="card flat">{p.dev.map((d) => <code key={d}>{d}</code>)}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** API 도구 하나를 고치는 칸 — 저장 버튼을 누를 때 서버가 검사한다 */
function ToolEditor({ value, busy, error, onSave, onCancel }: { value: ApiTool; busy: boolean; error: string; onSave: (t: ApiTool) => void; onCancel: () => void }) {
  const [t, setT] = useState<ApiTool>(value);
  const up = (fn: (d: ApiTool) => void) => setT((prev) => { const d = structuredClone(prev); fn(d); return d; });
  const listOut = t.outputs.find((o) => o.type === 'list');
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <h3>{value.id ? `「${value.name}」 고치기` : '새 API 도구'}</h3>
      <div className="grid3" style={{ gridTemplateColumns: '1fr 1fr 2fr' }}>
        <label className="f">아이디<input className="ctl sm mono" placeholder="shop_search" value={t.id} onChange={(e) => up((d) => { d.id = e.target.value.trim(); })} /><span className="help">영문 소문자 · 숫자 · 밑줄. 시나리오가 이 아이디로 부릅니다</span></label>
        <label className="f">이름<input className="ctl sm" placeholder="상품 검색" value={t.name} onChange={(e) => up((d) => { d.name = e.target.value; })} /></label>
        <label className="f">설명<input className="ctl sm" value={t.desc} onChange={(e) => up((d) => { d.desc = e.target.value; })} /></label>
      </div>
      <div className="grid3" style={{ gridTemplateColumns: '120px 1fr' }}>
        <label className="f">방식<select className="ctl sm" value={t.method} onChange={(e) => up((d) => { d.method = e.target.value as ApiTool['method']; })}><option>GET</option><option>POST</option></select></label>
        <label className="f">주소<input className="ctl sm mono" placeholder="http://host.docker.internal:8411/products?q={검색어}" value={t.url} onChange={(e) => up((d) => { d.url = e.target.value.trim(); })} /><span className="help">{'{입력 이름}'} 자리에 입력 값이 들어갑니다. 실행 서비스가 허용한 호스트(TOOL_ALLOWED_HOSTS)만 부릅니다</span></label>
      </div>
      {t.method === 'POST' && <label className="f">본문(JSON)<textarea className="ctl mono" rows={3} placeholder={'{"query": "{검색어}"}'} value={t.body || ''} onChange={(e) => up((d) => { d.body = e.target.value; })} /></label>}
      <label className="chk"><input type="checkbox" checked={!!t.raw} onChange={(e) => up((d) => { if (e.target.checked) d.raw = true; else delete d.raw; })} /> 원본 보내기 <span className="help">— 켜면 입력 폼의 제출 시 검증이 고객이 적은 값을 가리지 않고 그대로 보냅니다. 본인 확인처럼 원본이 꼭 필요한 API 만 켜세요</span></label>
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="help" style={{ fontWeight: 600 }}>요청 헤더 — API 키처럼 요청마다 실을 값(5개까지). 값은 잠가서 저장하고 다시 보여 주지 않습니다</span>
        {(t.headers ?? []).map((h, i) => (
          <div key={i} className="maprow" style={{ gridTemplateColumns: '1fr 2fr auto' }}>
            <input className="ctl sm mono" aria-label={`헤더 ${i + 1} 이름`} placeholder="X-Api-Key" value={h.name} onChange={(e) => up((d) => { d.headers![i] = { name: e.target.value.trim() }; })} />
            <input className="ctl sm mono" type="password" autoComplete="off" aria-label={`헤더 ${i + 1} 값`} placeholder={h.set ? '저장된 값 그대로 — 바꿀 때만 입력' : '값'} value={h.value ?? ''} onChange={(e) => up((d) => { d.headers![i].value = e.target.value; })} />
            <button className="btn xs" type="button" onClick={() => up((d) => { d.headers!.splice(i, 1); if (!d.headers!.length) delete d.headers; })}>빼기</button>
          </div>
        ))}
        {(t.headers?.length ?? 0) < 5 && <button className="btn xs" style={{ justifySelf: 'start' }} type="button" onClick={() => up((d) => { (d.headers ??= []).push({ name: '' }); })}>헤더 추가</button>}
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="help" style={{ fontWeight: 600 }}>입력 — 시나리오에서 변수를 이어 줄 자리</span>
        {t.inputs.map((inp, i) => (
          <div key={i} className="maprow" style={{ gridTemplateColumns: '2fr auto auto' }}>
            <input className="ctl sm" aria-label={`입력 ${i + 1} 이름`} placeholder="검색어" value={inp.label} onChange={(e) => up((d) => { d.inputs[i].label = e.target.value.trim(); })} />
            <label><input type="checkbox" checked={inp.req} onChange={(e) => up((d) => { d.inputs[i].req = e.target.checked; })} /> 필수</label>
            <button className="btn xs" type="button" onClick={() => up((d) => { d.inputs.splice(i, 1); })}>빼기</button>
          </div>
        ))}
        <button className="btn xs" style={{ justifySelf: 'start' }} type="button" onClick={() => up((d) => { d.inputs.push({ label: '', req: false }); })}>입력 추가</button>
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="help" style={{ fontWeight: 600 }}>출력 — 응답에서 꺼내 변수에 넣을 값(경로는 점으로 잇기, 예: data.items · 비우면 응답 전체)</span>
        {t.outputs.map((o, i) => (
          <div key={i} style={{ display: 'grid', gap: 6, borderLeft: '3px solid var(--line, #ddd)', paddingLeft: 8 }}>
            <div className="maprow" style={{ gridTemplateColumns: '1fr 1fr 110px 1fr auto' }}>
              <input className="ctl sm mono" aria-label={`출력 ${i + 1} 변수`} placeholder="변수(products)" value={o.key} onChange={(e) => up((d) => { d.outputs[i].key = e.target.value.trim(); })} />
              <input className="ctl sm" aria-label={`출력 ${i + 1} 이름`} placeholder="이름(상품 목록)" value={o.label} onChange={(e) => up((d) => { d.outputs[i].label = e.target.value; })} />
              <select className="ctl sm" aria-label={`출력 ${i + 1} 종류`} value={o.type} onChange={(e) => up((d) => { const x = d.outputs[i]; x.type = e.target.value as typeof x.type; if (x.type === 'list') { x.idPath ||= 'id'; x.columns ||= [{ key: 'name', label: '이름' }]; } else { delete x.idPath; delete x.columns; } })}><option value="text">글</option><option value="number">숫자</option><option value="list">목록</option></select>
              <input className="ctl sm mono" aria-label={`출력 ${i + 1} 응답 경로`} placeholder="응답 경로(items)" value={o.path} onChange={(e) => up((d) => { d.outputs[i].path = e.target.value.trim(); })} />
              <button className="btn xs" type="button" onClick={() => up((d) => { d.outputs.splice(i, 1); })}>빼기</button>
            </div>
            {o.type === 'list' && (
              <div style={{ display: 'grid', gap: 6, paddingLeft: 12 }}>
                <label className="f">고르면 저장할 값의 경로(항목 안)<input className="ctl sm mono" value={o.idPath || ''} placeholder="id" onChange={(e) => up((d) => { d.outputs[i].idPath = e.target.value.trim(); })} /></label>
                <span className="help">목록에 보여 줄 칸 — 항목 안의 경로와 칸 이름(첫 칸이 고른 뒤 고객 말풍선에 남습니다)</span>
                {(o.columns || []).map((c, j) => (
                  <div key={j} className="maprow" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
                    <input className="ctl sm mono" aria-label={`칸 ${j + 1} 경로`} placeholder="name" value={c.key} onChange={(e) => up((d) => { d.outputs[i].columns![j].key = e.target.value.trim(); })} />
                    <input className="ctl sm" aria-label={`칸 ${j + 1} 이름`} placeholder="상품명" value={c.label} onChange={(e) => up((d) => { d.outputs[i].columns![j].label = e.target.value; })} />
                    <button className="btn xs" type="button" onClick={() => up((d) => { d.outputs[i].columns!.splice(j, 1); })}>빼기</button>
                  </div>
                ))}
                <button className="btn xs" style={{ justifySelf: 'start' }} type="button" onClick={() => up((d) => { (d.outputs[i].columns ||= []).push({ key: '', label: '' }); })}>칸 추가</button>
              </div>
            )}
          </div>
        ))}
        <button className="btn xs" style={{ justifySelf: 'start' }} type="button" onClick={() => up((d) => { d.outputs.push({ key: '', label: '', type: 'text', path: '' }); })}>출력 추가</button>
      </div>
      <p className="help">결과: 2xx는 「성공」{listOut ? `(「${listOut.label || listOut.key}」 목록이 비면 「대상 없음」)` : ''} · 404는 「대상 없음」 · 그 밖 · 3초 초과 · 허용 안 된 주소는 「시스템 오류」. 각 결과가 시나리오 노드의 출구가 됩니다.</p>
      {error && <p className="tag-err" role="alert">{error}</p>}
      <div className="rowline" style={{ gap: 6 }}>
        <button className="btn pri" type="button" disabled={busy} onClick={() => onSave(t)}>{busy ? '저장하는 중…' : '저장'}</button>
        <button className="btn" type="button" disabled={busy} onClick={onCancel}>취소</button>
      </div>
    </div>
  );
}

/* ── 지식(문서) ── */
function KnowledgePage() {
  const docs = knowledgeDocs();
  const fallback = curBot().flows.find((f) => f.kind === '폴백');
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const open = KNOW.open;
  const doc = docs?.find((d) => d.id === open);
  const p = KNOW.probe;
  const mode = p ? probeMode(p) : null;
  return (
    <div className="pg">
      <PageHead title="지식(문서)" group="만들기" desc={<>시나리오가 받지 못한 질문과 시나리오 중간의 질문은 여기의 <b>공개된 문서</b>에서 근거를 찾아 답합니다(「{KIND_NAME['폴백']}」 흐름의 문서 검색 노드). 낱말과 뜻으로 함께 찾고, 언어 모델이 찾은 조각만으로 답하며 근거를 붙입니다. 근거가 약하거나 답에 인용이 없으면 답하지 않습니다.</>}>
        <input ref={fileRef} type="file" accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadDoc(f); }} />
        <button className="btn" disabled={KNOW.busy} onClick={() => fileRef.current?.click()} title=".md · .txt(UTF-8, 200KB 까지) · .pdf(10MB · 200쪽 까지, 쪽마다 나눠 넣음)">파일 올리기</button>
        <KnowledgeUrlButton />
        <button className="btn pri" disabled={KNOW.busy} onClick={() => guardDoc(() => openDoc('+'))}><Icon name="plus" size={16} />새 문서</button>
      </PageHead>
      <div className="grid2">
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <KnowledgeUrlForm />
          {!docs ? <p className="help">문서를 불러오는 중…</p> : (
            <>
              <p className="count">총 <b>{docs.length}</b>개 <span className="help">· 공개 {docs.filter((d) => d.live).length}개 · 제목(##) 단위로 조각을 나눕니다</span></p>
              {KNOW.error && <p className="tag-err">문서를 불러오지 못했습니다: {KNOW.error}</p>}
              <div className="table-wrap"><table className="out">
                <thead><tr><th>문서</th><th className="num">조각</th><th>상태</th><th>수정</th></tr></thead>
                <tbody>{docs.map((d) => (
                  <tr key={d.id} className={d.id === open ? 'on' : ''}>
                    <td><button className="linkbtn" onClick={() => { if (d.id !== KNOW.open) guardDoc(() => openDoc(d.id)); }}><b>{d.title}</b></button><SourceChip doc={d} /><br /><small className="mono">{d.id}</small></td>
                    <td className="num">{d.live ? d.live.chunks : d.chunks}</td>
                    <td>{d.live ? <span className="chip ok">공개 v{d.live.ver}</span> : <span className="chip">공개 전</span>}{d.live && d.dirty && <> <span className="chip warn">고친 초안 있음</span></>}</td>
                    <td><small>{d.updated}</small></td>
                  </tr>
                ))}</tbody>
              </table></div>
              {!docs.length && <p className="help">아직 문서가 없습니다. [새 문서]로 쓰거나 .md · .txt · .pdf 파일을 올리거나 웹 주소에서 가져오세요.</p>}
            </>
          )}
          {open && (
            <div className="card">
              <h3>{open === '+' ? '새 문서' : '문서 고치기'} {doc?.live && <span className="chip ok">공개 v{doc.live.ver} · {doc.live.at}</span>}</h3>
              {doc && <KnowledgeSourceLine doc={doc} />}
              <label className="f">제목<input className="ctl" maxLength={80} value={KNOW.draft.title} onChange={(e) => { KNOW.draft.title = e.target.value; emit(); }} /></label>
              <label className="f">본문(마크다운)<textarea className="ctl mono" rows={16} value={KNOW.draft.body} onChange={(e) => { KNOW.draft.body = e.target.value; emit(); }} /></label>
              <p className="help">{doc?.source?.kind === 'pdf' ? <>PDF 는 쪽마다 「## N쪽」 제목이 붙어 한 조각이 되고, 근거는 「{KNOW.draft.title || '제목'} › 2쪽」처럼 쪽 번호로 보입니다.</> : <>#, ##, ### 제목마다 한 조각이 되고, 근거는 「{KNOW.draft.title || '제목'} › 소제목」으로 보입니다.</>} 저장한 초안은 테스트 탭과 검색 시험에서 바로 쓰이고, 고객에게는 [공개]해야 나갑니다.</p>
              <div className="rowline">
                <button className="btn" disabled={KNOW.busy || !draftChanged()} title={!KNOW.busy && !draftChanged() ? '바뀐 것이 없습니다' : undefined} onClick={() => void saveDoc()}>저장</button>
                <button className="btn pri" disabled={KNOW.busy || (!!doc?.live && !doc.dirty && !draftChanged())} title={!KNOW.busy && !!doc?.live && !doc.dirty && !draftChanged() ? '공개본과 같아 공개할 것이 없습니다' : undefined} onClick={() => void publishDoc()}>{KNOW.busy ? '처리 중…' : '공개'}</button>
                <button className="btn ghost" onClick={() => guardDoc(closeDoc)}>닫기</button>
                <span className="sp" />
                {open !== '+' && <button className="btn danger" disabled={KNOW.busy} onClick={() => { if (deleteDocOk()) void deleteDoc(); }}>지우기</button>}
              </div>
              {KNOW.chunks && (
                <details>
                  <summary>저장된 초안의 조각 {KNOW.chunks.length}개</summary>
                  <ol className="trace">{KNOW.chunks.map((c) => <li key={c.id}><b>{c.heading}</b><span>{c.text.length > 120 ? c.text.slice(0, 120) + '…' : c.text}</span></li>)}</ol>
                </details>
              )}
            </div>
          )}
        </div>
        <div className="card" style={{ alignSelf: 'start' }}>
          <h3>검색 시험</h3>
          <p className="help">고객 대화와 같은 순서로 찾고 답합니다 — 낱말(BM25)과 뜻(임베딩)으로 찾아 섞은 뒤, 근거가 기준 이상이면 언어 모델이 답합니다. 키가 없으면 낱말로만 찾고 조각을 그대로 옮깁니다. 저장한 초안 문서도 넣어 찾습니다.</p>
          <input className="ctl" placeholder="예: 하루 전에 못 가게 되면 돈 돌려받나요?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void probe(q); }} aria-label="검색 시험 문장" />
          <div><button className="btn" disabled={KNOW.probing} onClick={() => void probe(q)}>{KNOW.probing ? '찾는 중…' : '찾기'}</button></div>
          {KNOW.probeError && <p className="tag-err">찾지 못했습니다: {KNOW.probeError}</p>}
          {p && (
            <>
              {mode!.notice && <p className="tag-warn">{mode!.notice}</p>}
              {p.reply
                ? <div className="bot" style={{ justifySelf: 'stretch', border: '1px solid var(--line)' }}>{p.reply.answer}<span className="src">근거: {p.reply.sources.join(' · ')} · {mode!.score(p.reply.score)}</span></div>
                : <p className="tag-warn">답하지 않습니다 — {p.notes.at(-1)}</p>}
              <div className="table-wrap"><table className="out">
                <thead><tr><th>찾은 조각</th>{!mode!.byWords && <th className="num">뜻</th>}<th className="num">낱말</th><th className="num" title="질문의 내용 낱말 가운데 이 조각에 있는 몫. 드문 낱말일수록 무겁게 셉니다">낱말 겹침</th>{!mode!.byWords && <th className="num">섞은 점수</th>}</tr></thead>
                <tbody>{p.hits.map((h) => (
                  <tr key={h.id}>
                    <td>{h.heading}</td>
                    {!mode!.byWords && <td className="num">{h.cosine.toFixed(2)}</td>}
                    <td className="num">{h.bm25.toFixed(1)}</td>
                    <td className="num">{mode!.percent(h.coverage)}{h.coverage && !h.specific ? ' · 흔한 낱말만' : ''}</td>
                    {!mode!.byWords && <td className="num">{h.rrf.toFixed(4)}</td>}
                  </tr>
                ))}</tbody>
              </table></div>
              <p className="help">{mode!.criterion} · 답 {mode!.noModel ? '조각 옮기기(모델 없음)' : p.service.answer} · 임베딩 {mode!.byWords ? '없음(낱말로만)' : p.service.embedding}</p>
              <details><summary>실행 기록</summary><ol className="trace">{p.notes.map((n, i) => <li key={i}><b>검색</b><span>{n}</span></li>)}</ol></details>
            </>
          )}
          {fallback && <p className="help">쓰는 곳: <button className="linkbtn" onClick={() => go('editor', fallback.id)}>{fallback.name} › 문서에서 찾기</button></p>}
        </div>
      </div>
    </div>
  );
}

/* ── 테스트 · 배포 ── */
function ReleasePage() {
  const bot = curBot(), res = bot.evalRun;
  const rate = res && res.length ? Math.round((res.filter((x) => x.ok).length / res.length) * 100) : null;
  return (
    <div className="pg">
      <PageHead title="테스트 · 배포" group="운영" desc={<>시나리오는 <b>초안</b>을 고치고, 검사와 평가를 통과하면 <b>공개</b>해 운영 버전이 됩니다. 초안을 고쳐도 운영 중인 버전은 그대로입니다.</>} />
      <ReleaseLine />
      <div className="table-wrap"><table className="out">
        <thead><tr><th>시나리오</th><th>운영</th><th>초안</th><th className="num">오류</th><th /></tr></thead>
        <tbody>
          {bot.flows.filter((f) => !f.archived).map((f) => {
            const e = errCount(f, bot), changed = unpublished(f);
            return (
              <tr key={f.id}>
                <td><b>{f.name}</b></td>
                <td>{f.live ? <>v{f.live.ver} <small>{f.live.at}</small></> : <small>없음</small>}</td>
                <td><span className="rowline">{changed ? <span className="chip brand">v{f.live ? f.live.ver + 1 : 1}</span> : <small>운영과 같음</small>}{f.dirty && <span className="chip warn">저장 안 됨</span>}</span></td>
                <td className="num">{e ? <span className="tag-err">{e}</span> : '0'}</td>
                <td className="num" style={{ whiteSpace: 'nowrap' }}><button className="btn xs" onClick={() => go('editor', f.id)}>열기</button> <button className="btn xs" disabled={!f.live} title={f.live ? '공개한 판과 지금 초안을 견줍니다' : '아직 공개한 판이 없습니다'} onClick={() => void openVersions(f.id)}>판 비교</button> <button className="btn xs pri" disabled={!changed} title={changed ? undefined : '운영 중인 버전과 같아 공개할 것이 없습니다'} onClick={() => { S.modal = { kind: 'publish', flow: f.id, memo: '' }; emit(); }}>공개</button></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <RegressionPanel />
      <div className="grid2">
        <div className="card">
          <h3>평가 세트 <span className="chip">{bot.evals.length}문장</span>{rate !== null && <span className={'chip ' + (rate >= 90 ? 'ok' : 'warn')}>정답률 {rate}%</span>}</h3>
          <p>고객 문장이 기대한 곳(인텐트 · 문서 · 상담사 · 근거 없음)으로 가는지 봅니다. 공개 조건: 오류 0건, 정답률 90% 이상.</p>
          <div className="rowline"><button className="btn pri" disabled={!bot.evals.length} title={bot.evals.length ? undefined : '평가 문장이 없어 돌릴 것이 없습니다'} onClick={() => void runEval().then((ok) => { if (ok) { S.toast = { text: '평가를 돌렸습니다', key: Date.now() }; emit(); } })}>평가 실행</button>{!bot.evals.length && <small className="help">평가 문장을 먼저 넣으세요.</small>}</div>
          {res && (
            <table className="out"><thead><tr><th>문장</th><th>기대</th><th>결과</th></tr></thead><tbody>
              {res.map((x) => (
                <tr key={x.q}><td>{x.q}</td><td>{x.expect}</td><td>{x.ok ? <span className="tag-ok">맞음</span> : <span className="rowline"><span className="tag-err">틀림</span><small>{x.got}</small>{!['문서', '근거 없음', '상담사'].includes(x.expect) && <button className="btn xs" onClick={() => addExample(x.expect, x.q)}>예시로 넣기</button>}</span>}</td></tr>
              ))}
            </tbody></table>
          )}
        </div>
        <div className="card">
          <h3>공개 이력</h3>
          {bot.history.length ? <ul>{bot.history.map((h, i) => <li key={i}><b>{h.flow} v{h.ver}</b> · {h.at}<br />{h.memo || '메모 없음'}</li>)}</ul> : bot.flows.some((f) => f.live) ? <p>이 화면에서 공개한 이력이 없습니다. 운영 중인 시나리오 {bot.flows.filter((f) => f.live).length}개는 처음 데이터로 들어온 공개본입니다.</p> : <p>공개 이력이 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}

/** 문서를 지워도 되는가 — 공개된 문서는 고객 답의 근거에서도 사라지므로 그렇게 알리고 묻는다 */
const deleteDocOk = () => {
  const doc = openedDoc();
  if (!doc) return true;
  return window.confirm(`「${doc.title}」 문서를 지웁니다.${doc.live ? ' 공개된 문서라 고객에게 나가는 답의 근거에서도 사라집니다.' : ''} 되돌릴 수 없습니다. 지울까요?`);
};

/* ── 최근 대화 통계 — 대시보드에 한 줄로. 통계 API(4-ST)의 최근 7일, 누르면 통계 화면(같은 기간)으로 간다 ── */
function RecentTalks() {
  const stats = recentStats();
  if (stats === undefined) return <p className="help">최근 대화를 세는 중…</p>;
  if (stats === null) return <p className="help">최근 대화 통계를 읽지 못했습니다(대화 실행 서비스가 꺼져 있거나, 읽기 전용 데모입니다).</p>;
  const o = stats.totals;
  const open = () => { STATS.range = presetRange('7'); go('stats'); };
  return (
    <>
      <div className="kpis">
        <button type="button" className="metric" onClick={open}><small>최근 7일 대화</small><b>{o.sessions}</b><span>고객이 한 번이라도 입력한 대화</span></button>
        <button type="button" className="metric" onClick={open}><small>챗봇이 답한 대화</small><b>{o.done + o.doc + o.answered}</b><span>시나리오 완료 {o.done} · 문서 {o.doc} · 간편 답변 {o.answered}</span></button>
        <button type="button" className="metric" onClick={open}><small>못 알아들은 대화</small><b className={o.missed ? 'bad' : undefined}>{o.missed}</b><span>비율 {pct(stats.rates.missed)}{o.limited > 0 && ` · 상한 안내 ${o.limited}`}</span></button>
        <button type="button" className="metric" onClick={open}><small>상담사 연결 · 중간에 멈춤</small><b>{o.handoff + o.waiting}</b><span>상담사 연결 {o.handoff} · 입력 중 멈춤 {o.waiting}{o.inProgress > 0 && ` · 진행 중 ${o.inProgress}`}</span></button>
      </div>
      <button type="button" className="linkbtn" onClick={open}>기간 · 시나리오별로 보기 →</button>
    </>
  );
}

/** 못 알아들은 말 한 줄 — 인텐트를 골라 그 말을 예시 문장으로 넣는다([학습]을 눌러야 반영된다) */
function MissedRow({ text, count, lastAt }: { text: string; count: number; lastAt: string }) {
  const bot = curBot();
  const [intent, setIntent] = useState('');
  const [added, setAdded] = useState('');
  // 가려진 값이 든 말([휴대폰 번호] …)은 예시로 넣지 않는다 — 표시가 그대로 예시 문장이 된다
  const masked = /\[[^\]]+\]/.test(text);
  const already = bot.intents.find((i) => i.examples.some((e) => e.text === text))?.name ?? added;
  return (
    <tr>
      <td>{text}</td>
      <td className="num">{count}</td>
      <td style={{ whiteSpace: 'nowrap' }}>{shortTime(lastAt)}</td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {already ? <span className="chip ok">#{already} 예시에 있음</span> : masked ? <small>가려진 값이 있어 넣지 않음</small> : (
          <span className="rowline" style={{ flexWrap: 'nowrap' }}>
            <select className="ctl sm" value={intent} onChange={(e) => setIntent(e.target.value)} aria-label={`「${text}」을 넣을 인텐트`}>
              <option value="">인텐트 고르기</option>
              {bot.intents.map((i) => <option key={i.name} value={i.name}>#{i.name}</option>)}
            </select>
            <button className="btn sm" disabled={!intent} onClick={() => void addExample(intent, text).then((ok) => { if (ok) setAdded(intent); })}>예시로 넣기</button>
          </span>
        )}
      </td>
    </tr>
  );
}

/** 못 알아들은 말 — 인텐트의 예시 문장이나 지식 문서로 넣어 주면 알아듣게 된다 */
function MissedCard() {
  const stats = conversationStats();
  if (!stats || !stats.missed.length) return null;
  return (
    <div className="card">
      <h3>못 알아들은 말 <span className="chip">{stats.missed.length}</span> <span className="help">최근 {stats.days}일 · 많이 나온 순</span></h3>
      <p className="help">인텐트로도 문서로도 답하지 못한 고객의 말입니다. 인텐트를 골라 [예시로 넣기]를 누르면 그 인텐트의 예시 문장이 되고, <button className="linkbtn" onClick={() => go('intents')}>인텐트</button> 화면에서 [학습]을 누르면 다음부터 알아듣습니다. 규정 · 안내를 묻는 말이면 <button className="linkbtn" onClick={() => go('knowledge')}>지식 문서</button>에 내용을 넣어 주세요. 휴대폰 번호 같은 값은 가려서 보여 줍니다.</p>
      <div className="table-wrap"><table className="out">
        <thead><tr><th>고객의 말</th><th className="num">횟수</th><th>마지막</th><th>인텐트 예시로</th></tr></thead>
        <tbody>{stats.missed.map((m) => <MissedRow key={m.text} text={m.text} count={m.count} lastAt={m.lastAt} />)}</tbody>
      </table></div>
    </div>
  );
}

/* ── 대화 기록 — 고객과 실제로 나눈 대화. 대화 실행 서비스가 가진 것을 설계 서비스가 읽어다 준다 ── */
function LogMessage({ m }: { m: ViewMessage }) {
  if (m.type === 'user') return <div className="me">{m.text}</div>;
  if (m.type === 'notice') return <div className="sysline">{m.text}</div>;
  if (m.type === 'form') {
    const filled = m.fields.filter((f) => m.values[f.key]).map((f) => `${f.label} ${m.values[f.key]}`);
    return <div className="sysline">입력 폼 「{m.title}」 · {m.done ? (m.abandoned ? '다른 문의로 넘어가 닫음' : `낸 값: ${filled.join(' · ') || '없음'}`) : '입력을 기다리는 중'}</div>;
  }
  if (m.type === 'chart') {
    // 고객에게 보인 모양 그대로(그때 그린 데이터)
    return <div className="lwrap"><ChartView m={m} /><div className="sysline">차트 · {m.kind === 'bar' ? '막대' : '선'} · 점 {m.labels.length}개{m.compacted ? ' · 요약만 남음' : ''}</div></div>;
  }
  if (m.type === 'web') {
    // 고객에게 보인 모양 그대로(그때 정리한 본문) — 시트였던 것은 입구 카드로, 누르면 시트로 연다
    return (
      <div className="lwrap">
        <WebView m={m} />
        <div className="sysline">{m.ok ? `웹 콘텐츠 · ${m.display === 'sheet' ? '전체 화면 시트' : '대화창 카드'}${m.truncated ? ' · 앞부분만' : ''}` : '웹 콘텐츠를 불러오지 못함'}</div>
      </div>
    );
  }
  if (m.type === 'list') {
    // 고객에게 보인 모양 그대로(그때 그린 결과) — 누를 수는 없다
    const chosen = m.chosen === null ? null : m.names[m.chosen];
    return (
      <div className="lwrap">
        <ListView m={m} />
        <div className="sysline">{chosen ? `고른 것: ${chosen}` : m.pick !== 'next' ? (m.pick === 'link' ? '링크 목록(누르면 새 창)' : '보여 주기만 한 목록') : m.done ? '고르지 않고 넘어감' : '고르기를 기다리는 중'}</div>
      </div>
    );
  }
  return (
    <div className="bot">
      {m.text}
      {(m.sources?.length || m.source) && <span className="src">근거 · {(m.sources?.length ? m.sources : [m.source]).join(' · ')}</span>}
      {m.via && <span className="via">{m.via}</span>}
    </div>
  );
}

function LogsPage() {
  const list = conversations();
  const loading = CONV.loading === S.botId;
  const detail = CONV.detail;
  return (
    <div className="pg">
      <PageHead title="대화 기록" group="운영" desc="고객과 실제로 나눈 대화입니다. 어느 시나리오를 지나갔고 어떻게 끝났는지 보여 줍니다.">
        <button className="btn" disabled={loading} onClick={() => void loadConversations()}>{loading ? '불러오는 중…' : '새로 고침'}</button>
      </PageHead>
      <p className="help">대화 실행 서비스가 가진 대화 가운데 고객이 한 번이라도 입력한 것을 최근 순으로 50개까지 보여 줍니다. 휴대폰 번호 · 사업자등록번호 · 이메일은 고객이 직접 친 문장 안에서도 가려서 저장되고, 그 밖의 말은 그대로 보입니다. 오래된 대화는 설정한 시간이 지나면 지워집니다.</p>
      {CONV.hidden ? <div className="notice warn"><Icon name="alert" /><span>{CONV.hidden}</span></div>
        : CONV.error ? <div className="notice warn"><Icon name="alert" /><span><b>대화 기록을 불러오지 못했습니다.</b> {CONV.error}</span></div>
        : !list ? <div className="empty">불러오는 중…</div>
        : !list.length ? <div className="empty">아직 대화가 없습니다. 챗봇 페이지에서 말을 걸면 여기에 보입니다.</div>
        : (
          <div className="grid2">
            <div className="table-wrap"><table className="out">
              <thead><tr><th>마지막 입력</th><th>처음 한 말</th><th>지나간 길</th><th className="num">입력</th><th>결과</th></tr></thead>
              <tbody>{list.map((c) => (
                <tr key={c.id} className={c.id === CONV.open ? 'on' : undefined}>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="linkbtn" onClick={() => void openConversation(c.id)}>{shortTime(c.updatedAt) || '시각 없음'}</button></td>
                  <td>{c.firstText || <small>말 없이 보기 · 폼만</small>}</td>
                  <td>{c.path.length ? c.path.join(' › ') : <small>시나리오 없음</small>}</td>
                  <td className="num">{c.turns}</td>
                  <td style={{ whiteSpace: 'nowrap' }}><span className={'chip ' + OUTCOME_LABEL[c.outcome]?.[0]}>{OUTCOME_LABEL[c.outcome]?.[1] ?? c.outcome}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
            <div className="card" style={{ alignSelf: 'start' }}>
              {!CONV.open ? <p className="help">왼쪽에서 시각을 누르면 그 대화를 보여 줍니다.</p>
                : CONV.detailLoading ? <p className="help">대화를 불러오는 중…</p>
                : CONV.detailError ? <p className="tag-err">대화를 불러오지 못했습니다: {CONV.detailError}</p>
                : detail && (
                  <>
                    <h3>대화 보기 · {shortTime(detail.summary.startedAt)} 시작</h3>
                    <p className="help">{detail.summary.channel || '채널 없음'} · 릴리스 {detail.summary.release} · 입력 {detail.summary.turns}번 · <span className={'chip ' + OUTCOME_LABEL[detail.summary.outcome]?.[0]}>{OUTCOME_LABEL[detail.summary.outcome]?.[1]}</span></p>
                    <div className="chat" style={{ background: 'var(--chat-bg)', borderRadius: 10 }}>{detail.messages.map((m) => <LogMessage key={m.index} m={m} />)}</div>
                    <details><summary>실행 기록 {detail.trace.length}줄</summary><ol className="trace">{detail.trace.map((line, i) => <li key={i}><b>{line.kind}</b><span>{line.text}</span></li>)}</ol></details>
                  </>
                )}
            </div>
          </div>
        )}
      {!CONV.hidden && <MissedCard />}
    </div>
  );
}
