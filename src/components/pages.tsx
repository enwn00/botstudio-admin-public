'use client';

import { useState } from 'react';
import { addExample, copyFlow, deleteFlow, go, registerAllContexts, registerContext, resetDemo, runEval, switchBot, toggleFlow } from '@/lib/actions';
import { BASIC_PARTS, DOCS, PARTS, searchDocs } from '@/lib/catalog';
import { gkey, startIntent, startOf, versionLabel } from '@/lib/graph';
import { iga } from '@/lib/josa';
import { KIND_NAME, KIND_WHEN, isBasicFlow, kindLabel } from '@/lib/labels';
import { chatUrl } from '@/lib/links';
import { SYS_VARS, botVarUsage, classify, errCount, isRegistered, warnCount } from '@/lib/rules';
import { ED, S, curBot, emit } from '@/lib/store';
import type { Flow } from '@/lib/types';
import { Icon } from './icons';
import { PageHead } from './PageHead';
import SkinPage from './SkinPage';

export function Page() {
  switch (S.route) {
    case 'bots': return <BotsPage />;
    case 'skin': return <SkinPage />;
    case 'flows': return <FlowsPage />;
    case 'intents': return <IntentsPage />;
    case 'contexts': return <VariablesPage />;
    case 'parts': return <ToolsPage />;
    case 'knowledge': return <KnowledgePage />;
    case 'release': return <ReleasePage />;
    case 'logs': return <LogsPage />;
    default: return <HomePage />;
  }
}

const openNewFlow = () => { S.modal = { kind: 'newflow', how: 'blank' }; emit(); };
const openNewBot = () => { S.modal = { kind: 'newbot', how: 'blank', ch: ['웹 채팅'] }; emit(); };
const kindChip = (f: Flow) => <span className={'chip' + (isBasicFlow(f.kind) ? ' info' : '')}>{kindLabel(f.kind)}</span>;
/** 운영 버전과 초안이 다른 흐름 — 공개해야 고객에게 보인다 */
const unpublished = (f: Flow) => !f.live || gkey(f.graph) !== gkey(f.live.graph);

/* ── 봇 목록 ── */
function BotsPage() {
  return (
    <div className="pg">
      <PageHead title="봇 목록" inBot={false} desc="봇을 고르면 그 봇의 대시보드로 들어갑니다. 시나리오 · 인텐트 · 변수 · 스킨은 봇마다 따로 있습니다.">
        <button className="btn ghost" onClick={() => { if (window.confirm('봇 · 시나리오 · 공개 이력을 처음 데이터로 되돌립니다. 지금까지 저장 · 공개한 내용은 사라집니다. 되돌릴까요?')) void resetDemo(); }} title="개발용 — 데이터베이스를 처음 데이터로 되돌립니다">처음 데이터로 되돌리기</button>
        <button className="btn pri" onClick={openNewBot}><Icon name="plus" size={16} />새 봇 만들기</button>
      </PageHead>
      <p className="count">총 <b>{S.bots.length}</b>개</p>
      <div className="grid3">
        {S.bots.map((b) => {
          const live = b.flows.filter((f) => f.live).length, errs = b.flows.reduce((a, f) => a + errCount(f, b), 0);
          return (
            <div key={b.id} className="botcard">
              <header><div><h3>{b.name}</h3><p>{b.desc || '설명 없음'}</p></div>{b.id === S.botId && <span className="chip brand">지금 봇</span>}</header>
              <div className="meta">{b.channels.map((c) => <span key={c} className="chip">{c}</span>)}</div>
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
    </div>
  );
}

/* ── 대시보드 ── */
function HomePage() {
  const bot = curBot();
  const issues = bot.flows.map((f) => ({ f, e: errCount(f, bot), w: warnCount(f, bot) })).filter((x) => x.e || x.w);
  const errs = issues.reduce((a, x) => a + x.e, 0), warns = issues.reduce((a, x) => a + x.w, 0);
  const live = bot.flows.filter((f) => f.live && f.active).length, waiting = bot.flows.filter(unpublished).length;
  const examples = bot.intents.reduce((a, i) => a + i.keys.length, 0);
  return (
    <div className="pg">
      <PageHead title={bot.name} desc={<>{bot.desc || '설명 없음'} · 채널 {bot.channels.join(', ')}</>}>
        <button className="btn" onClick={() => go('flows')}>시나리오 목록</button>
        <button className="btn pri" onClick={() => { go('flows'); openNewFlow(); }}><Icon name="plus" size={16} />새 시나리오</button>
      </PageHead>
      <div className="kpis">
        <button type="button" className="metric" onClick={() => go('flows')}><small>시나리오</small><b>{bot.flows.length}</b><span>고객에게 보이는 것 {live}개</span></button>
        <button type="button" className="metric" onClick={() => go('release')}><small>공개를 기다리는 변경</small><b>{waiting}</b><span>초안이 운영 버전과 다른 시나리오</span></button>
        <button type="button" className="metric" onClick={() => go('flows')}><small>고쳐야 하는 오류</small><b className={errs ? 'bad' : undefined}>{errs}</b><span>확인해 볼 곳 {warns}건</span></button>
        <button type="button" className="metric" onClick={() => go('intents')}><small>인텐트</small><b>{bot.intents.length}</b><span>예시 문장 {examples}개</span></button>
      </div>
      <p className="help">대화 수 · 완료율 같은 통계는 아직 없습니다. 대화를 서버에 저장하는 단계에서 붙입니다.</p>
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
          <h3 style={{ marginTop: 8 }}>최근 공개</h3>
          {bot.history.length ? <ul>{bot.history.slice(0, 5).map((h, i) => <li key={i}><b>{h.flow} v{h.ver}</b> · {h.at}<br />{h.memo || '메모 없음'}</li>)}</ul> : <p>공개 이력이 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}

/* ── 시나리오 목록 ── */
const FLOW_FILTERS = ['전체', '일반', '기본 흐름', '문제 있음'];

function FlowsPage() {
  const bot = curBot(), q = S.flowSearch.trim();
  let flows = bot.flows.filter((f) => !q || f.name.includes(q) || startIntent(f).includes(q));
  if (S.flowFilter === '일반') flows = flows.filter((f) => !isBasicFlow(f.kind));
  if (S.flowFilter === '기본 흐름') flows = flows.filter((f) => isBasicFlow(f.kind));
  if (S.flowFilter === '문제 있음') flows = flows.filter((f) => errCount(f, bot) || warnCount(f, bot));
  return (
    <div className="pg">
      <PageHead title="시나리오" group="대화 설계" desc={<>시나리오 하나가 대화 흐름 하나입니다. <b>일반</b>은 인텐트로 시작하고, <b>기본 흐름</b>(시작 인사 · 못 알아들었을 때 · 상담사 연결)은 봇이 정해진 때 부릅니다.</>}>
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
            const v = versionLabel(f), e = errCount(f, bot), w = warnCount(f, bot), st = startOf(f.graph), basic = isBasicFlow(f.kind);
            return (
              <tr key={f.id}>
                <td><span className="rowline"><button className="linkbtn" onClick={() => go('editor', f.id)}>{f.name}</button>{kindChip(f)}</span></td>
                <td>{basic ? (st?.cfg.event || KIND_WHEN[f.kind]) : (st?.cfg.intent ? `인텐트 「${st.cfg.intent}」` : <span className="tag-err">인텐트 없음</span>)}</td>
                <td className="num">{f.graph.nodes.length}</td>
                <td><span className="rowline"><span className={'chip ' + v.tone}>{v.text}</span>{f.dirty && <span className="chip warn">저장 안 됨</span>}{e > 0 && <span className="chip err">오류 {e}</span>}{w > 0 && <span className="chip">확인 {w}</span>}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}><small>{f.updated}</small></td>
                <td><label className="switch" title="꺼 두면 시작 조건이 와도 이 시나리오를 쓰지 않습니다"><input type="checkbox" checked={f.active} onChange={(ev) => void toggleFlow(f.id, ev.target.checked)} aria-label={`${f.name} 사용`} /><span /></label></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {S.confirmDel === f.id ? <><span className="help">지울까요?</span> <button className="btn xs danger" onClick={() => void deleteFlow(f.id)}>지우기</button> <button className="btn xs" onClick={() => { S.confirmDel = null; emit(); }}>취소</button></>
                    : <><button className="btn xs" onClick={() => go('editor', f.id)}>편집</button> <button className="btn xs" onClick={() => { go('editor', f.id); ED.tab = 'test'; emit(); }}>테스트</button> <button className="btn xs" onClick={() => void copyFlow(f.id)}>복사</button> <button className="btn xs ghost" disabled={basic} title={basic ? '기본 흐름은 지울 수 없습니다' : undefined} onClick={() => { S.confirmDel = f.id; emit(); }}>삭제</button></>}
                </td>
              </tr>
            );
          }) : <tr><td colSpan={7}><div className="empty">맞는 시나리오가 없습니다.</div></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

/* ── 인텐트 ── */
function IntentsPage() {
  const bot = curBot();
  const [draft, setDraft] = useState(S.intentQ);
  const r = S.intentQ ? classify(S.intentQ, bot) : null;
  const test = () => { S.intentQ = draft; emit(); };
  const fallback = KIND_NAME['폴백'];
  return (
    <div className="pg">
      <PageHead title="인텐트" group="대화 설계" desc="고객이 하려는 일입니다. 고객 말에 예시 문장이 들어 있으면 그 인텐트로 보고, 연결된 시나리오를 시작합니다." />
      <div className="grid2">
        <div style={{ display: 'grid', gap: 12 }}>
          <p className="count">총 <b>{bot.intents.length}</b>개</p>
          <div className="table-wrap"><table className="out">
            <thead><tr><th>인텐트</th><th>예시 문장</th><th>시작하는 시나리오</th></tr></thead>
            <tbody>
              {bot.intents.length ? bot.intents.map((i) => {
                const f = bot.flows.find((x) => startIntent(x) === i.name);
                return (
                  <tr key={i.name}>
                    <td><b>{i.name}</b></td>
                    <td>
                      <div className="rowline" style={{ gap: 6 }}>{i.keys.map((k) => <span key={k} className="chip">{k}</span>)}</div>
                      <input className="ctl sm" style={{ marginTop: 8, maxWidth: 320 }} placeholder="예시 문장을 넣고 Enter" aria-label={`${i.name} 예시 추가`}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExample(i.name, e.currentTarget.value); e.currentTarget.value = ''; } }} />
                    </td>
                    <td>{f ? <button className="linkbtn" onClick={() => go('editor', f.id)}>{f.name}</button> : <span className="tag-warn">없음</span>}</td>
                  </tr>
                );
              }) : <tr><td colSpan={3}><div className="empty">인텐트가 없습니다. 시나리오를 만들 때 시작 인텐트를 함께 만듭니다.</div></td></tr>}
            </tbody>
          </table></div>
        </div>
        <div className="card">
          <h3>의도 테스트</h3>
          <p>문장을 넣으면 인텐트 → 문서 → 근거 없음 순서로 어디로 가는지 보여 줍니다.</p>
          <input className="ctl" placeholder="예: 예약 날짜 옮기고 싶어요" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') test(); }} aria-label="의도 테스트 문장" />
          <div><button className="btn" onClick={test}>확인</button></div>
          {r && (
            <div className="card flat">
              <b>{r.label}</b>
              <p>{r.kind === 'intent' ? `예시 「${r.key}」${iga(r.key)} 들어 있어 「${r.intent}」 시나리오(${r.flow ? r.flow.name : '연결된 시나리오 없음'})로 갑니다.` : r.kind === 'doc' ? `인텐트에 없어서 문서에서 찾았습니다: ${r.doc.name} ${r.doc.where}, 유사도 ${r.doc.score}` : r.kind === 'handoff' ? '상담사 연결 흐름으로 갑니다.' : `인텐트에도 문서에도 없습니다. 「${fallback}」 흐름이 모른다고 안내합니다.`}</p>
              {r.kind === 'none' && <div className="rowline">{bot.intents.map((i) => <button key={i.name} className="btn xs" onClick={() => addExample(i.name, S.intentQ)}>「{i.name}」 예시로 넣기</button>)}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── 변수 ── */
function VariablesPage() {
  const bot = curBot(), use = botVarUsage(bot);
  const unreg = Object.keys(use).filter((k) => !isRegistered(bot, k) && use[k].made.length);
  return (
    <div className="pg">
      <PageHead title="변수" group="대화 설계" desc="대화하는 동안 기억하는 값입니다. 노드가 만든 출력은 자동으로 변수가 되고, 여기에 등록하면 설명과 묶음을 붙여 다른 시나리오에서도 고를 수 있습니다." />
      {unreg.length > 0 && (
        <div className="card" style={{ background: 'var(--warn-bg)', borderColor: 'transparent' }}>
          <h3>등록 안 된 이름 <span className="chip warn">{unreg.length}</span></h3>
          <p>시나리오가 만들지만 아직 등록하지 않은 이름입니다. 편집기에서 저장할 때도 함께 등록합니다.</p>
          <div className="rowline">{unreg.map((k) => <button key={k} className="btn xs" onClick={() => registerContext(k)}>{k} 등록</button>)}<button className="btn xs pri" onClick={registerAllContexts}>모두 등록</button></div>
        </div>
      )}
      <p className="count">총 <b>{SYS_VARS.length + bot.contexts.length}</b>개 <span className="help">· 시스템 {SYS_VARS.length}개 포함</span></p>
      <div className="table-wrap"><table className="out">
        <thead><tr><th>이름</th><th>설명</th><th>묶음</th><th>만드는 곳</th><th>쓰는 곳</th></tr></thead>
        <tbody>
          {SYS_VARS.map((v) => <tr key={v.key}><td><code>{v.key}</code></td><td>{v.label}</td><td><span className="chip info">시스템</span></td><td><small>봇이 채움</small></td><td><small>{(use[v.key]?.used || []).join(', ') || '-'}</small></td></tr>)}
          {bot.contexts.map((c) => { const u = use[c.name] || { made: [], used: [] }; return <tr key={c.name}><td><code>{c.name}</code></td><td>{c.desc}</td><td><span className="chip">{c.group}</span></td><td><small>{u.made.join(', ') || '-'}</small></td><td><small>{u.used.join(', ') || '-'}</small></td></tr>; })}
        </tbody>
      </table></div>
    </div>
  );
}

/* ── API 도구 ── */
function ToolsPage() {
  const view = S.partsView, cls = ['ok', 'warn', 'err'];
  return (
    <div className="pg">
      <PageHead title="API 도구" group="대화 설계" desc={<>바깥 시스템의 API를 <b>업무 이름</b>으로 한 번 감싼 것입니다. 모든 도구가 같은 모양(입력 · 출력 · 결과 3갈래)이라, 시나리오를 만드는 사람은 고르고 잇기만 합니다.</>}>
        <div className="seg">{([['planner', '기획자로 보기'], ['dev', '개발자로 보기']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { S.partsView = k; emit(); }}>{l}</button>)}</div>
      </PageHead>
      <p className="count">총 <b>{PARTS.length + BASIC_PARTS.length}</b>개 <span className="help">· 도구 호출 결과는 아직 정해진 값으로 돌려줍니다(실제 API 연결 전)</span></p>
      <div className="grid3">
        {PARTS.map((p) => (
          <div key={p.id} className="card">
            <h3><span className="chip">도구</span>{p.name}</h3><p>{p.desc}</p>
            <p><b>입력</b> {p.inputs.map((i) => i.label + (i.req ? '(필수)' : '')).join(', ')}</p>
            <p><b>출력</b> {p.outputs.map((o, i) => <span key={o.key}>{i > 0 && ', '}{o.label}{view === 'dev' && <> <code>{o.key}</code></>}</span>)}</p>
            <div className="rowline" style={{ gap: 6 }}>{p.results.map((r, i) => <span key={r} className={'chip ' + cls[Math.min(i, 2)]}>{r}</span>)}</div>
            {view === 'dev' && <div className="card flat"><p className="help">개발자 설정 · 기획자 화면에서는 숨깁니다</p>{p.dev.map((d) => <code key={d}>{d}</code>)}</div>}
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

/* ── 지식(문서) ── */
function KnowledgePage() {
  const [draft, setDraft] = useState(S.knowledgeQ);
  const d = S.knowledgeQ ? searchDocs(S.knowledgeQ) : null;
  const fallback = curBot().flows.find((f) => f.kind === '폴백');
  const find = () => { S.knowledgeQ = draft; emit(); };
  return (
    <div className="pg">
      <PageHead title="지식(문서)" group="대화 설계" desc={<>시나리오가 받지 못한 질문은 <b>「{KIND_NAME['폴백']}」 흐름</b>의 문서 검색 노드가 여기서 근거를 찾아 답합니다. 근거가 기준보다 약하면 답하지 않습니다.</>}>
        <button className="btn" disabled title="문서 올리기는 아직 없습니다. 지금은 넣어 둔 문서로만 찾습니다">문서 올리기</button>
      </PageHead>
      <div className="grid2">
        <div style={{ display: 'grid', gap: 12 }}>
          <p className="count">총 <b>{DOCS.length}</b>개 <span className="help">· 문서 검색은 아직 넣어 둔 문서에서 낱말로 찾습니다</span></p>
          <div className="table-wrap"><table className="out">
            <thead><tr><th>문서</th><th className="num">조각</th><th>색인</th><th>수정</th></tr></thead>
            <tbody>{DOCS.map((x) => <tr key={x.name}><td><b>{x.name}</b></td><td className="num">{x.chunks}</td><td><span className="chip ok">색인 완료</span></td><td><small>{x.updated}</small></td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h3>검색 시험</h3>
          <input className="ctl" placeholder="예: 취소 수수료 있어요?" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') find(); }} aria-label="검색 시험 문장" />
          <div><button className="btn" onClick={find}>찾기</button></div>
          {S.knowledgeQ && (d
            ? <div className="bot" style={{ justifySelf: 'stretch', border: '1px solid var(--line)' }}>{d.answer}<span className="src">근거: {d.name} {d.where} · 유사도 {d.score}</span></div>
            : <p className="tag-warn">근거 없음 — 답하지 않습니다(기준 0.75).</p>)}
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
      <div className="table-wrap"><table className="out">
        <thead><tr><th>시나리오</th><th>운영</th><th>초안</th><th className="num">오류</th><th /></tr></thead>
        <tbody>
          {bot.flows.map((f) => {
            const e = errCount(f, bot), changed = unpublished(f);
            return (
              <tr key={f.id}>
                <td><b>{f.name}</b></td>
                <td>{f.live ? <>v{f.live.ver} <small>{f.live.at}</small></> : <small>없음</small>}</td>
                <td><span className="rowline">{changed ? <span className="chip brand">v{f.live ? f.live.ver + 1 : 1}</span> : <small>운영과 같음</small>}{f.dirty && <span className="chip warn">저장 안 됨</span>}</span></td>
                <td className="num">{e ? <span className="tag-err">{e}</span> : '0'}</td>
                <td className="num" style={{ whiteSpace: 'nowrap' }}><button className="btn xs" onClick={() => go('editor', f.id)}>열기</button> <button className="btn xs pri" disabled={!changed} onClick={() => { S.modal = { kind: 'publish', flow: f.id, memo: '' }; emit(); }}>공개</button></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <div className="grid2">
        <div className="card">
          <h3>평가 세트 <span className="chip">{bot.evals.length}문장</span>{rate !== null && <span className={'chip ' + (rate >= 90 ? 'ok' : 'warn')}>정답률 {rate}%</span>}</h3>
          <p>고객 문장이 기대한 곳(인텐트 · 문서 · 상담사 · 근거 없음)으로 가는지 봅니다. 공개 조건: 오류 0건, 정답률 90% 이상.</p>
          <div><button className="btn pri" onClick={() => { runEval(); S.toast = { text: '평가를 돌렸습니다', key: Date.now() }; emit(); }}>평가 실행</button></div>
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
          {bot.history.length ? <ul>{bot.history.map((h, i) => <li key={i}><b>{h.flow} v{h.ver}</b> · {h.at}<br />{h.memo || '메모 없음'}</li>)}</ul> : <p>공개 이력이 없습니다.</p>}
        </div>
      </div>
    </div>
  );
}

/* ── 대화 기록 — 화면 모양만 있다. 대화를 서버에 저장하기 전까지는 아래 예시를 보여 준다 ── */
const SAMPLE_LOGS = [
  { at: '11/12 14:02', ch: '웹 채팅', path: '시작 인사 › 예약 변경 › 회원 확인 › 회원 찾기 › 예약 내역 › 바꿀 일시 › 변경 완료', result: ['ok', '시나리오 완료'], talk: [['me', '예약 변경'], ['bot', '먼저 회원 확인이 필요해요.'], ['me', '개인 · 홍길동 · 010-****-5678'], ['bot', '예약 일시를 바꿨어요.']] },
  { at: '11/12 13:47', ch: '카카오톡', path: '못 알아들었을 때 › 문서에서 찾기(환불규정.pdf 2조)', result: ['info', '문서로 답함'], talk: [['me', '취소 수수료 있어요?'], ['bot', '예약 시작 24시간 전까지는 무료로…']] },
  { at: '11/12 13:30', ch: '웹 채팅', path: '예약 변경 › 회원 확인 › 회원 찾기(대상 없음) › 회원 없음 안내 › 회원 확인', result: ['warn', '중간 이탈'], talk: [['me', '예약 바꾸고 싶어요'], ['bot', '입력하신 정보로 회원을 찾지 못했어요.']] },
  { at: '11/12 12:58', ch: '웹 채팅', path: '못 알아들었을 때 › 문서에서 찾기(근거 없음) › 모름 안내', result: ['warn', '근거 없음'], talk: [['me', '오늘 점심 뭐 먹지?'], ['bot', '잘 이해하지 못했어요.']] },
  { at: '11/12 11:15', ch: '카카오톡', path: '예약 변경 › 회원 확인(인증 3회 실패) › 상담사 연결', result: ['err', '상담사 연결'], talk: [['me', '예약 변경'], ['bot', '상담사에게 연결할게요.']] },
];

function LogsPage() {
  const cur = SAMPLE_LOGS[S.logOpen] || SAMPLE_LOGS[0];
  return (
    <div className="pg">
      <PageHead title="대화 기록" group="운영" desc="대화마다 어느 시나리오와 노드를 지나갔는지 보여 줍니다." />
      <div className="notice warn"><Icon name="alert" /><span><b>아래는 예시 데이터입니다.</b> 대화를 서버에 저장하는 기능이 아직 없어, 화면 모양만 먼저 만들어 두었습니다.</span></div>
      <div className="grid2">
        <div className="table-wrap"><table className="out">
          <thead><tr><th>시간</th><th>채널</th><th>지나간 길</th><th>결과</th></tr></thead>
          <tbody>{SAMPLE_LOGS.map((l, i) => <tr key={l.at} className={i === S.logOpen ? 'on' : undefined}><td style={{ whiteSpace: 'nowrap' }}><button className="linkbtn" onClick={() => { S.logOpen = i; emit(); }}>{l.at}</button></td><td style={{ whiteSpace: 'nowrap' }}>{l.ch}</td><td>{l.path}</td><td><span className={'chip ' + l.result[0]}>{l.result[1]}</span></td></tr>)}</tbody>
        </table></div>
        <div className="card"><h3>대화 보기 · {cur.at}</h3><div className="chat" style={{ background: 'var(--chat-bg)', borderRadius: 10 }}>{cur.talk.map(([w, t], i) => <div key={i} className={w}>{t}</div>)}</div></div>
      </div>
    </div>
  );
}
