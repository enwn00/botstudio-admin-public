'use client';

// 인텐트 · 엔터티 — 고객 말을 알아듣는 데 쓰는 데이터를 고친다.
// 저장은 모두 서버를 거치고(actions 의 saveNlu), 새로 넣은 예시는 [학습]을 눌러야 추론에 쓰인다.
import { useState } from 'react';
import { addExample, addIntent, go, removeExample, removeIntent, saveEntities, saveThresholds, setIntentRefuse, trainBot, untrainedCount, updateIntent } from '@/lib/actions';
import { startIntent } from '@/lib/graph';
import { eulreul } from '@/lib/josa';
import { KIND_NAME } from '@/lib/labels';
import { SYSTEM_ENTITIES, entityName, extractEntities } from '@/lib/nlu';
import { refuseError } from '@/lib/intentRefuse';
import { classified } from '@/lib/preview';
import { S, curBot, emit } from '@/lib/store';
import type { Bot, Entity, Intent, Slot } from '@/lib/types';
import { Icon } from './icons';
import { PageHead } from './PageHead';

/** 이 시나리오가 지금 고객에게 나가는가 — 공개돼 있고 사용이 켜져 있다(릴리스에 실리는 조건과 같다) */
const serving = (flow: { live: unknown; active: boolean }) => !!flow.live && flow.active;

const BAND_LABEL = { ok: ['ok', '바로 시작'], ask: ['warn', '되묻기'], fail: ['err', '못 알아들음'] } as const;
const flowOfIntent = (bot: Bot, name: string) => bot.flows.find((f) => f.kind === '일반' && startIntent(f) === name);

/** 문장 속 엔터티를 색으로 표시한다 */
function Tagged({ text, entities }: { text: string; entities: Entity[] }) {
  const found = extractEntities(text, entities), out: React.ReactNode[] = [];
  let pos = 0;
  found.forEach((g, i) => {
    if (g.s > pos) out.push(text.slice(pos, g.s));
    out.push(<mark key={i} className="ent" title={`${entityName(entities, g.entity)}${g.value !== g.text ? ' = ' + g.value : ''}`}>{g.text}<i>{entityName(entities, g.entity)}</i></mark>);
    pos = g.e;
  });
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}

/* ── 인텐트 ── */
export function IntentsPage() {
  const bot = curBot(), pending = untrainedCount(bot.intents);
  const open = bot.intents.find((i) => i.name === S.intentOpen);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', desc: '' });
  const create = async () => { if (!draft.name.trim()) return; if (await addIntent(draft.name, draft.desc)) { S.intentOpen = draft.name.trim(); setDraft({ name: '', desc: '' }); setAdding(false); } emit(); };

  return (
    <div className="pg">
      <PageHead title="인텐트" group="언어 이해" desc="고객이 하려는 일입니다. 고객 말이 예시 문장과 얼마나 닮았는지로 인텐트를 고르고, 연결된 시나리오를 시작합니다. 새로 넣은 예시는 [학습]을 눌러야 반영됩니다.">
        {bot.nlu.trainedAt && <span className="help">마지막 학습 {bot.nlu.trainedAt}</span>}
        <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} />인텐트 추가</button>
        <button className={'btn' + (pending ? ' pri' : '')} onClick={() => void trainBot()} disabled={S.saving || !bot.intents.length} title={bot.intents.length ? undefined : '인텐트가 없어 학습할 것이 없습니다 — [인텐트 추가]부터 하세요'}>{S.saving ? '학습 중…' : pending ? `학습 (${pending})` : '학습'}</button>
      </PageHead>

      {pending > 0 && <div className="notice warn"><Icon name="alert" /><span><b>학습 전 예시가 {pending}개 있습니다.</b> [학습]을 눌러야 테스트와 챗봇 페이지에 반영됩니다.</span></div>}

      <div className="grid2">
        <div style={{ display: 'grid', gap: 16 }}>
          {adding && (
            <div className="card">
              <h3>새 인텐트</h3>
              <div className="row2" style={{ gridTemplateColumns: '1fr 2fr' }}>
                <label className="f">이름<input className="ctl" autoFocus value={draft.name} maxLength={40} placeholder="예: 주차 문의" onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void create(); }} /></label>
                <label className="f">설명<input className="ctl" value={draft.desc} maxLength={200} placeholder="어떤 말을 이 인텐트로 볼지" onChange={(e) => setDraft({ ...draft, desc: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void create(); }} /></label>
              </div>
              <div className="rowline"><button className="btn pri" onClick={() => void create()} disabled={!draft.name.trim()}>만들기</button><button className="btn ghost" onClick={() => setAdding(false)}>취소</button></div>
            </div>
          )}
          <p className="count">총 <b>{bot.intents.length}</b>개</p>
          <div className="table-wrap"><table className="out">
            <thead><tr><th>인텐트</th><th>설명</th><th className="num">예시</th><th>연결</th></tr></thead>
            <tbody>
              {bot.intents.length ? bot.intents.map((i) => {
                const f = flowOfIntent(bot, i.name), wait = i.examples.filter((e) => !e.trained).length;
                return (
                  <tr key={i.name} className={S.intentOpen === i.name ? 'on' : undefined}>
                    <td style={{ whiteSpace: 'nowrap' }}><button className="linkbtn" onClick={() => { S.intentOpen = S.intentOpen === i.name ? '' : i.name; emit(); }}>#{i.name}</button></td>
                    <td>{i.desc || <small>설명 없음</small>}</td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>{i.examples.length}{wait > 0 && <> <span className="chip warn">학습 전 {wait}</span></>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {f && <button className="linkbtn" onClick={() => go('editor', f.id)}>{f.name}</button>}
                      {f && !serving(f) && <> <span className="chip warn" title="시나리오가 공개 전이거나 꺼져 있어 고객에게는 나가지 않습니다">{f.live ? '사용 끔' : '공개 전'}</span></>}
                      {(!f || !serving(f)) && i.answer && <> <span className="chip info" title={f ? '시나리오가 고객에게 나가기 전까지 이 답이 나갑니다' : undefined}>간편 답변</span></>}
                      {i.refuse && <> <span className="chip" title="확인 질문 없이 간편 답변(거절 답)을 바로 줍니다">거절 · 범위 밖</span></>}
                      {!f && !i.answer && <span className="tag-warn">없음</span>}
                    </td>
                  </tr>
                );
              }) : <tr><td colSpan={4}><div className="empty">인텐트가 없습니다. [인텐트 추가]로 만들고 예시 문장을 넣어 주세요.</div></td></tr>}
            </tbody>
          </table></div>
          {open ? <IntentDetail key={open.name} bot={bot} intent={open} /> : bot.intents.length > 0 && <p className="help">인텐트 이름을 누르면 예시 문장 · 슬롯 · 간편 답변을 고칠 수 있습니다.</p>}
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <IntentTest bot={bot} />
          <Thresholds key={`${bot.id}:${bot.nlu.ok}:${bot.nlu.ask}`} bot={bot} />
        </div>
      </div>
    </div>
  );
}

function IntentDetail({ bot, intent }: { bot: Bot; intent: Intent }) {
  const flow = flowOfIntent(bot, intent.name);
  const [desc, setDesc] = useState(intent.desc);
  const [slots, setSlots] = useState<Slot[]>(intent.slots);
  const [answer, setAnswer] = useState(intent.answer);
  const [refuseErr, setRefuseErr] = useState('');
  // 거절로 표시된 인텐트에서 간편 답변을 비우면 서버가 저장을 거절한다 — 미리 같은 문장으로 알린다
  const answerErr = refuseError(intent.name, answer, !!intent.refuse);
  const slotsChanged = JSON.stringify(slots) !== JSON.stringify(intent.slots);
  const entityOptions: [string, string][] = [...bot.entities.map((e): [string, string] => [e.id, e.name]), ...SYSTEM_ENTITIES.map((e): [string, string] => [e.id, e.name + ' (기본)'])];
  const setSlot = (i: number, change: Partial<Slot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...change } : s)));

  return (
    <div className="card">
      <h3>#{intent.name}
        <span className="sp" style={{ flex: 1 }} />
        <button className="btn xs danger" disabled={!!flow} title={flow ? `시나리오 「${flow.name}」의 시작 인텐트라 지울 수 없습니다` : undefined}
          onClick={() => { if (window.confirm(intentDeleteText(bot, intent))) void removeIntent(intent.name).then((ok) => { if (ok) { S.intentOpen = ''; emit(); } }); }}>인텐트 지우기</button>
      </h3>
      <label className="f">설명
        <span className="rowline" style={{ flexWrap: 'nowrap' }}>
          <input className="ctl" value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} />
          <button className="btn sm" disabled={desc === intent.desc} title={desc === intent.desc ? '바뀐 것이 없습니다' : undefined} onClick={() => void updateIntent(intent.name, { desc }, '설명을 저장했습니다')}>저장</button>
        </span>
      </label>

      <h3 style={{ marginTop: 8 }}>예시 문장 <span className="chip">{intent.examples.length}</span></h3>
      <ul className="exlist">
        {intent.examples.map((e) => (
          <li key={e.text}>
            <span><Tagged text={e.text} entities={bot.entities} /></span>
            {!e.trained && <span className="chip warn">학습 전</span>}
            <button type="button" className="iconbtn" aria-label={`「${e.text}」 지우기`} title="지우기" onClick={() => void removeExample(intent.name, e.text)}><Icon name="trash" size={16} /></button>
          </li>
        ))}
        {!intent.examples.length && <li><span className="help">예시가 없으면 이 인텐트로 알아듣지 못합니다. 고객이 실제로 할 만한 말을 5개 이상 넣어 주세요.</span></li>}
      </ul>
      <input className="ctl" placeholder="예시 문장을 넣고 Enter — 색이 칠해진 낱말은 엔터티입니다" aria-label={`${intent.name} 예시 추가`}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const el = e.currentTarget; void addExample(intent.name, el.value).then((ok) => { if (ok) el.value = ''; }); } }} />

      <h3 style={{ marginTop: 8 }}>슬롯 <span className="help">발화에서 뽑은 엔터티 값을 변수에 넣습니다</span></h3>
      {slots.map((s, i) => (
        <div key={i} className="slotrow">
          <select className="ctl" value={s.entity} onChange={(e) => setSlot(i, { entity: e.target.value })} aria-label={`슬롯 ${i + 1} 엔터티`}>
            <option value="">(엔터티 고르기)</option>{entityOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <span className="help">→ 변수</span>
          <input className="ctl mono" value={s.name} placeholder="예: branch" onChange={(e) => setSlot(i, { name: e.target.value.trim() })} aria-label={`슬롯 ${i + 1} 변수 이름`} />
          <button type="button" className="iconbtn" aria-label={`슬롯 ${i + 1} 지우기`} title="지우기" onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Icon name="trash" size={16} /></button>
        </div>
      ))}
      <div className="rowline">
        <button className="btn sm" onClick={() => setSlots([...slots, { name: '', entity: '' }])}><Icon name="plus" size={16} />슬롯 추가</button>
        {slotsChanged && <button className="btn sm pri" onClick={() => void updateIntent(intent.name, { slots }, '슬롯을 저장했습니다')}>슬롯 저장</button>}
        {slotsChanged && <button className="btn sm ghost" onClick={() => setSlots(intent.slots)}>되돌리기</button>}
      </div>

      <h3 style={{ marginTop: 8 }}>간편 답변 <span className="help">시나리오 없이 바로 답하는 말</span></h3>
      {flow && serving(flow) ? <p className="help">시나리오 「{flow.name}」이 고객에게 나가고 있어 간편 답변은 쓰이지 않습니다.</p> : (
        <>
          {flow && <p className="help">시나리오 「{flow.name}」이 {flow.live ? '꺼져 있어' : '아직 공개 전이라'}, 고객에게는 이 간편 답변이 나갑니다. 시나리오를 공개하고 켜면 시나리오가 대신 시작됩니다.</p>}
          <textarea className="ctl" rows={3} value={answer} maxLength={500} placeholder="비워 두면 답하지 않고 「못 알아들었을 때」 흐름으로 갑니다" onChange={(e) => { setAnswer(e.target.value); setRefuseErr(''); }} aria-label="간편 답변" />
          {answerErr && <p className="tag-err" role="alert">{answerErr}</p>}
          <div><button className="btn sm" disabled={answer === intent.answer || !!answerErr} title={answerErr || (answer === intent.answer ? '바뀐 것이 없습니다' : undefined)} onClick={() => void updateIntent(intent.name, { answer }, '간편 답변을 저장했습니다')}>저장</button></div>
          {(
            <>
              <label className="rowline">
                <span className="switch"><input type="checkbox" checked={!!intent.refuse} aria-label="거절 · 범위 밖"
                  onChange={(e) => {
                    const on = e.target.checked, err = refuseError(intent.name, answer, on);
                    setRefuseErr(err);
                    if (!err) void setIntentRefuse(intent.name, on, answer);
                  }} /><span /></span>
                거절 · 범위 밖
              </label>
              <p className="help">켜면 이 인텐트로 알아들었을 때 「혹시 ○○을 도와드릴까요?」라고 되묻지 않고 위 간편 답변(거절할 때 할 말)을 바로 보냅니다. 켜면 간편 답변도 함께 저장합니다.{flow ? ' 시나리오를 공개하고 켜면 시나리오가 대신 시작되어 이 표시는 쓰이지 않습니다.' : ''}</p>
              {refuseErr && <p className="tag-err" role="alert">{refuseErr}</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}

function IntentTest({ bot }: { bot: Bot }) {
  const [draft, setDraft] = useState(S.intentQ);
  const q = S.intentQ;
  // 대화 실행 서비스의 엔진으로 나눈다(고객 대화와 같은 결과). 처음 보는 문장이면 잠깐 「확인하는 중」이다
  const { result: r, error } = q ? classified(q, bot) : { result: null, error: '' };
  const top = r ? r.candidates : [];
  const flow = r?.flowId ? bot.flows.find((f) => f.id === r.flowId) : undefined;
  const test = () => { S.intentQ = draft.trim(); emit(); };
  const band = r ? (r.kind === 'intent' ? r.band! : r.kind === 'none' ? 'fail' : null) : null;
  return (
    <div className="card">
      <h3>의도 테스트</h3>
      <p>문장을 넣으면 어느 인텐트로, 얼마나 확신하고 가는지 보여 줍니다. 학습된 예시만 씁니다. 고객 대화와 같은 대화 실행 서비스의 엔진으로 나눕니다.</p>
      <input className="ctl" placeholder="예: 시간 좀 바꿀 수 있을까요" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') test(); }} aria-label="의도 테스트 문장" />
      <div><button className="btn" onClick={test}>확인</button></div>
      {q && !r && (error ? <p className="tag-err">나누지 못했습니다: {error}</p> : <p className="help">확인하는 중…</p>)}
      {r && (
        <div className="card flat">
          <p><Tagged text={q} entities={bot.entities} /></p>
          <div className="rowline"><b>{r.kind === 'intent' ? `#${r.intent}` : r.kind === 'doc' ? `문서 · ${r.doc!.label}` : r.kind === 'handoff' ? '상담사 연결' : '근거 없음'}</b>{band && <span className={'chip ' + BAND_LABEL[band][0]}>{BAND_LABEL[band][1]}</span>}</div>
          <p>
            {r.kind === 'intent' && r.band === 'ok' && (flow ? `시나리오 「${flow.name}」${eulreul(flow.name)} 시작합니다.` : r.answer ? '간편 답변으로 바로 답합니다.' : '연결된 시나리오도 간편 답변도 없어 답하지 못합니다.')}
            {r.kind === 'intent' && r.band === 'ask' && `확신이 부족해 「${r.intent}${eulreul(r.intent!)} 도와드릴까요?」 하고 되묻습니다.`}
            {r.kind === 'doc' && `맞는 인텐트가 없어 문서에서 찾았습니다: ${r.doc!.source}, 근거 점수 ${r.doc!.score} — 실제 대화에서는 이 근거로 답합니다`}
            {r.kind === 'handoff' && '상담사 연결 흐름으로 갑니다.'}
            {r.kind === 'none' && `인텐트에도 문서에도 없습니다. 「${KIND_NAME['폴백']}」 흐름이 모른다고 안내합니다.`}
          </p>
          {r.kind === 'intent' && r.example && <p className="help">가장 닮은 예시: 「{r.example}」</p>}
          {top.length > 0 && (
            <div className="cands" aria-label="인텐트 후보">
              {top.map((x) => (
                <div key={x.intent} className="cand">
                  <span>#{x.intent}</span>
                  <span className="bar"><i className={x.band} style={{ width: `${Math.round(x.conf * 100)}%` }} /></span>
                  <b>{x.conf.toFixed(2)}</b>
                </div>
              ))}
              <p className="help">확신 기준 {bot.nlu.ok.toFixed(2)} · 되묻기 기준 {bot.nlu.ask.toFixed(2)}</p>
            </div>
          )}
          {r.entities.length > 0 && <p className="help">뽑은 값: {r.entities.map((g) => `${g.name} = ${g.value}`).join(', ')}</p>}
          {(r.kind === 'none' || (r.kind === 'intent' && r.band === 'ask')) && bot.intents.length > 0 && (
            <div className="rowline">{(top.length ? top.map((x) => x.intent) : bot.intents.slice(0, 3).map((i) => i.name)).map((name) => <button key={name} className="btn xs" onClick={() => void addExample(name, q)}>#{name} 예시로 넣기</button>)}</div>
          )}
        </div>
      )}
    </div>
  );
}

function Thresholds({ bot }: { bot: Bot }) {
  const [ok, setOk] = useState(String(bot.nlu.ok));
  const [ask, setAsk] = useState(String(bot.nlu.ask));
  const o = Number(ok), a = Number(ask);
  const valid = o > 0 && o <= 1 && a > 0 && a < o;
  const changed = o !== bot.nlu.ok || a !== bot.nlu.ask;
  return (
    <div className="card">
      <h3>추론 기준</h3>
      <p>확신도가 <b>확신 기준</b> 이상이면 바로 시작하고, <b>되묻기 기준</b> 이상이면 「○○을 도와드릴까요?」 하고 되묻습니다. 그 아래면 못 알아들은 것으로 봅니다.</p>
      <div className="row2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <label className="f">확신 기준<input className="ctl" type="number" min={0.05} max={1} step={0.05} value={ok} onChange={(e) => setOk(e.target.value)} /></label>
        <label className="f">되묻기 기준<input className="ctl" type="number" min={0.05} max={0.95} step={0.05} value={ask} onChange={(e) => setAsk(e.target.value)} /></label>
      </div>
      {!valid && <p className="tag-err" style={{ fontWeight: 500 }}>되묻기 기준은 0보다 크고 확신 기준보다 낮아야 합니다.</p>}
      <div><button className="btn sm" disabled={!valid || !changed} title={!valid ? '값이 올바르지 않습니다' : !changed ? '바뀐 것이 없습니다' : undefined} onClick={() => void saveThresholds(o, a)}>저장</button></div>
    </div>
  );
}

/* ── 엔터티 ── */
const NEW = '+';
const suggestId = (entities: Entity[]) => { let n = entities.length + 1; while (entities.some((e) => e.id === `entity_${n}`)) n++; return `entity_${n}`; };

export function EntitiesPage() {
  const bot = curBot();
  const open = S.entityOpen === NEW ? null : bot.entities.find((e) => e.id === S.entityOpen);
  const editing = S.entityOpen === NEW || !!open;
  const usedBy = (id: string) => bot.intents.filter((i) => i.slots.some((s) => s.entity === id)).map((i) => i.name);
  const [probe, setProbe] = useState('판교점 대회의실을 내일 오후 2시에 예약하고 싶어요');
  const found = extractEntities(probe, bot.entities);

  return (
    <div className="pg">
      <PageHead title="엔터티" group="언어 이해" desc="고객 말에서 뽑아내는 값입니다. 목록(대표값 + 동의어)이나 정규식으로 만들고, 인텐트의 슬롯에 연결하면 그 값이 변수로 들어갑니다. 예시 문장에서는 엔터티 자리를 빼고 비교하므로, 지점 이름이 달라도 같은 인텐트로 알아듣습니다.">
        <button className="btn pri" onClick={() => { S.entityOpen = NEW; emit(); }}><Icon name="plus" size={16} />엔터티 추가</button>
      </PageHead>
      <div className="grid2">
        <div style={{ display: 'grid', gap: 16 }}>
          <p className="count">만든 엔터티 <b>{bot.entities.length}</b>개</p>
          <div className="table-wrap"><table className="out">
            <thead><tr><th>이름</th><th>종류</th><th>값</th><th>슬롯으로 쓰는 인텐트</th></tr></thead>
            <tbody>
              {bot.entities.length ? bot.entities.map((e) => (
                <tr key={e.id} className={S.entityOpen === e.id ? 'on' : undefined}>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="linkbtn" onClick={() => { S.entityOpen = S.entityOpen === e.id ? '' : e.id; emit(); }}>@{e.name}</button><br /><small><code>{e.id}</code></small></td>
                  <td style={{ whiteSpace: 'nowrap' }}><span className="chip">{e.type === 'list' ? '목록' : '정규식'}</span>{e.echoHide && <> <span className="chip">말풍선 가림</span></>}</td>
                  <td>{e.type === 'list' ? <>{e.values.slice(0, 4).map((v) => v.value).join(', ')}{e.values.length > 4 && ` 외 ${e.values.length - 4}개`}</> : <code>{e.pattern}</code>}</td>
                  <td>{usedBy(e.id).map((n) => '#' + n).join(', ') || <small>없음</small>}</td>
                </tr>
              )) : <tr><td colSpan={4}><div className="empty">만든 엔터티가 없습니다. 지점 · 상품 이름처럼 봇마다 다른 낱말을 넣어 두면 발화에서 뽑아 씁니다.</div></td></tr>}
            </tbody>
          </table></div>

          <p className="count">기본 엔터티 <b>{SYSTEM_ENTITIES.length}</b>개 <span className="help">· 만들지 않아도 쓸 수 있습니다</span></p>
          <div className="table-wrap"><table className="out">
            <thead><tr><th>이름</th><th>설명</th><th>예</th></tr></thead>
            <tbody>{SYSTEM_ENTITIES.map((e) => <tr key={e.id}><td style={{ whiteSpace: 'nowrap' }}><b>@{e.name}</b><br /><small><code>{e.id}</code></small></td><td>{e.desc}</td><td><small>{e.example}</small></td></tr>)}</tbody>
          </table></div>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          {editing && <EntityEditor key={S.entityOpen} bot={bot} entity={open || null} usedBy={open ? usedBy(open.id) : []} />}
          <div className="card">
            <h3>추출 시험</h3>
            <p>문장을 넣으면 어떤 값이 뽑히는지 보여 줍니다. 동의어로 말해도 대표값으로 맞춥니다.</p>
            <input className="ctl" value={probe} onChange={(e) => setProbe(e.target.value)} aria-label="추출 시험 문장" />
            <div className="card flat">
              <p><Tagged text={probe} entities={bot.entities} /></p>
              {found.length ? <ul>{found.map((g, i) => <li key={i}><b>{entityName(bot.entities, g.entity)}</b> = {g.value}{g.value !== g.text && <small> (말한 그대로: {g.text})</small>}</li>)}</ul> : <p className="help">뽑힌 값이 없습니다.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type ValueRow = { value: string; synonyms: string };

function EntityEditor({ bot, entity, usedBy }: { bot: Bot; entity: Entity | null; usedBy: string[] }) {
  const [id, setId] = useState(entity?.id ?? suggestId(bot.entities));
  const [name, setName] = useState(entity?.name ?? '');
  const [desc, setDesc] = useState(entity?.desc ?? '');
  const [type, setType] = useState<Entity['type']>(entity?.type ?? 'list');
  const [rows, setRows] = useState<ValueRow[]>(entity?.values.length ? entity.values.map((v) => ({ value: v.value, synonyms: v.synonyms.join(', ') })) : [{ value: '', synonyms: '' }]);
  const [pattern, setPattern] = useState(entity?.pattern ?? '');
  const [echoHide, setEchoHide] = useState(entity?.echoHide === true);
  const [sample, setSample] = useState('');
  const close = () => { S.entityOpen = ''; emit(); };
  const setRow = (i: number, change: Partial<ValueRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...change } : r)));

  let patternOk = true, matched = '';
  if (type === 'regex' && pattern) { try { matched = new RegExp(pattern).exec(sample)?.[0] ?? ''; } catch { patternOk = false; } }

  const built: Entity = {
    id: id.trim(), name: name.trim(), desc: desc.trim(), type,
    values: type === 'list' ? rows.filter((r) => r.value.trim()).map((r) => ({ value: r.value.trim(), synonyms: r.synonyms.split(',').map((w) => w.trim()).filter(Boolean) })) : [],
    pattern: type === 'regex' ? pattern : '',
    ...(echoHide ? { echoHide: true } : {}),
  };
  const save = async () => {
    const next = entity ? bot.entities.map((e) => (e.id === entity.id ? built : e)) : [...bot.entities, built];
    if (await saveEntities(next, `「${built.name}」 엔터티를 저장했습니다`)) close();
  };
  const remove = async () => {
    if (!entity || !window.confirm(entityDeleteText(bot, entity))) return;
    if (await saveEntities(bot.entities.filter((e) => e.id !== entity.id), `「${entity.name}」 엔터티를 지웠습니다`)) close();
  };

  return (
    <div className="card">
      <h3>{entity ? `@${entity.name} 고치기` : '새 엔터티'}</h3>
      <div className="row2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <label className="f">이름<input className="ctl" autoFocus={!entity} value={name} maxLength={40} placeholder="예: 지점" onChange={(e) => setName(e.target.value)} /></label>
        <label className="f">ID<input className="ctl mono" value={id} maxLength={31} disabled={!!entity} title={entity ? '슬롯이 이 ID로 가리키고 있어 바꿀 수 없습니다' : undefined} onChange={(e) => setId(e.target.value)} /></label>
      </div>
      <label className="f">설명<input className="ctl" value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} /></label>
      <div className="rowline"><span className="help">종류</span>
        <div className="seg">{([['list', '목록(대표값 + 동의어)'], ['regex', '정규식']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)}>{l}</button>)}</div>
      </div>
      {type === 'list' ? (
        <>
          <div className="erow head"><span>대표값</span><span>동의어(쉼표로 나눔)</span><span /></div>
          {rows.map((r, i) => (
            <div key={i} className="erow">
              <input className="ctl" value={r.value} maxLength={40} placeholder="예: 강남점" onChange={(e) => setRow(i, { value: e.target.value })} aria-label={`값 ${i + 1} 대표값`} />
              <input className="ctl" value={r.synonyms} placeholder="예: 강남, 강남역점" onChange={(e) => setRow(i, { synonyms: e.target.value })} aria-label={`값 ${i + 1} 동의어`} />
              <button type="button" className="iconbtn" aria-label={`값 ${i + 1} 지우기`} title="지우기" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Icon name="trash" size={16} /></button>
            </div>
          ))}
          <div><button className="btn sm" onClick={() => setRows([...rows, { value: '', synonyms: '' }])}><Icon name="plus" size={16} />값 추가</button></div>
        </>
      ) : (
        <>
          <label className="f">정규식<input className="ctl mono" value={pattern} maxLength={200} placeholder="예: R-\d{4}-\d{4}" onChange={(e) => setPattern(e.target.value)} aria-invalid={!patternOk} /></label>
          <label className="f">시험해 볼 말<input className="ctl" value={sample} placeholder="예: 예약번호는 R-2611-0031이에요" onChange={(e) => setSample(e.target.value)} /></label>
          {!patternOk ? <p className="tag-err" style={{ fontWeight: 500 }}>정규식을 읽을 수 없습니다.</p> : sample && <p className="help">{matched ? <>뽑힌 값: <b>{matched}</b></> : '맞는 부분이 없습니다.'}</p>}
        </>
      )}
      <label className="chk"><input type="checkbox" checked={echoHide} onChange={(e) => setEchoHide(e.target.checked)} /> 말풍선에서 가림</label>
      <p className="help">고객이 말로 친 이 값(휴대폰 뒤 4자리 · 매체 코드 같은)을 고객 말풍선과 대화 기록에서 ●●●● 로 가립니다. 슬롯 · 변수에는 값을 그대로 씁니다.</p>
      {usedBy.length > 0 && <p className="help">슬롯으로 쓰는 인텐트: {usedBy.map((n) => '#' + n).join(', ')} — 쓰는 동안은 지울 수 없습니다.</p>}
      <div className="rowline">
        <button className="btn pri" onClick={() => void save()} disabled={!built.name || !built.id || !patternOk}>저장</button>
        <button className="btn ghost" onClick={close}>취소</button>
        <span style={{ flex: 1 }} />
        {entity && <button className="btn danger" onClick={() => void remove()} disabled={usedBy.length > 0}>지우기</button>}
      </div>
    </div>
  );
}

/** 시나리오 그래프 안에서 그 이름(인텐트 이름 · 엔터티 id)을 쓰는 시나리오 — 인텐트 분기 · 보기의 엔터티 연결 */
const flowsMentioning = (bot: Bot, needle: string) => bot.flows.filter((f) => !f.archived && JSON.stringify(f.graph).includes(needle)).map((f) => `「${f.name}」`);
const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(' · ')} 외 ${list.length - 3}개` : list.join(' · '));

/** 인텐트 지우기 확인 문장 — 무엇이 사라지고 어디에 영향이 가는지(시작 인텐트인 시나리오가 있으면 단추가 막혀 여기 오지 않는다) */
export function intentDeleteText(bot: Bot, intent: Intent): string {
  const used = flowsMentioning(bot, JSON.stringify(intent.name));
  return `「${intent.name}」 인텐트와 예시 문장 ${intent.examples.length}개를 지웁니다. 이 인텐트로 알아듣던 말은 더는 이 인텐트로 잡히지 않습니다.`
    + (intent.answer.trim() ? " 이 인텐트에 붙은 간편 답변도 나가지 않습니다." : "")
    + (used.length ? ` 시나리오 ${names(used)}의 인텐트 분기에서 이 인텐트를 쓰고 있어 그 분기로 가지 않게 됩니다.` : '')
    + ' 되돌릴 수 없습니다. 지울까요?';
}

/** 엔터티 지우기 확인 문장 — 그 엔터티를 쓰는 슬롯 · 보기를 알린다 */
export function entityDeleteText(bot: Bot, entity: Entity): string {
  const slots = bot.intents.flatMap((it) => it.slots.filter((s) => s.entity === entity.id).map((s) => `#${it.name}.${s.name}`));
  const options = flowsMentioning(bot, `"entity":{"id":${JSON.stringify(entity.id)}`);
  return `「${entity.name}」 엔터티를 지웁니다.`
    + (slots.length ? ` 이 엔터티를 쓰는 슬롯 ${slots.length}개(${names(slots)})는 말에서 값을 뽑지 못하게 됩니다.` : '')
    + (options.length ? ` 시나리오 ${names(options)}의 보기에 이어 둔 엔터티 연결도 끊깁니다.` : '')
    + (!slots.length && !options.length ? ' 이 엔터티를 쓰는 슬롯 · 보기는 없습니다.' : '')
    + ' 되돌릴 수 없습니다. 지울까요?';
}
