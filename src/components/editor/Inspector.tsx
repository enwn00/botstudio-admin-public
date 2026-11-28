'use client';

import { useRef } from 'react';
import { armUndo, deleteSel, dupNode, go, markDirty, missingToHandoff, mutate, restartTest } from '@/lib/actions';
import { FIELD_TYPES, TYPES, allParts, listColumnsOf, moduleExits, partById, portTone, portsOf } from '@/lib/catalog';
import { knowledgeDocs } from '@/lib/knowledge';
import { ancestors, edgeFrom, setEdge, startOf } from '@/lib/graph';
import { iga } from '@/lib/josa';
import { OPS, OPS_BY_TYPE, allVars, branchSentence, isRegistered, moduleUsers, noValue, type Branch, type CondRow, visibleSentence } from '@/lib/rules';
import { ED, curBot, curFlow, emit, selNode, toast } from '@/lib/store';
import type { Flow, GNode, VarInfo } from '@/lib/types';

type Field = { key: string; label: string; type: string; required: boolean; options?: string[]; visible: { target: string; op: string; value: string } | null };

/** 글자 칸: 칸에 들어갈 때 되돌리기 지점을 한 번 남기고, 칠 때마다 그래프를 고친다. */
const text = (value: string, set: (v: string) => void) => ({
  value: value ?? '',
  onFocus: () => { ED.undoArmed = true; },
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { armUndo(); set(e.target.value); markDirty(); emit(); },
});
const renamePort = (f: Flow, n: GNode, from: string, to: string) => { f.graph.edges.forEach((e) => { if (e.from === n.id && e.port === from) e.port = to; }); };
const TONE_CHIP = { ok: 'ok', warn: 'warn', err: 'err', nt: 'brand' } as const;

function varOptions(f: Flow, vars: Record<string, VarInfo>, opts: { node?: string; only?: (v: VarInfo) => boolean; empty?: string } = {}) {
  const list = Object.values(vars).filter((v) => !opts.only || opts.only(v));
  const anc = opts.node ? ancestors(f.graph, opts.node) : null;
  const opt = (v: VarInfo) => <option key={v.key} value={v.key}>{v.label} · {v.key}</option>;
  if (!anc) return [<option key="" value="">{opts.empty || '(고르세요)'}</option>, ...list.map(opt)];
  const before = list.filter((v) => v.sys || v.from.some((id) => anc.has(id)));
  const after = list.filter((v) => !before.includes(v));
  return [
    <option key="" value="">{opts.empty || '(고르세요)'}</option>,
    <optgroup key="b" label="앞 단계에서 만든 값">{before.map(opt)}</optgroup>,
    after.length ? <optgroup key="a" label="뒤에서 만드는 값(주의)">{after.map(opt)}</optgroup> : null,
  ];
}

export default function Inspector() {
  const f = curFlow()!, bot = curBot(), n = selNode();
  const taRef = useRef<HTMLTextAreaElement>(null);

  if (ED.sel?.kind === 'edge') {
    const e = f.graph.edges.find((x) => x.id === ED.sel!.id);
    if (!e) return null;
    const a = f.graph.nodes.find((x) => x.id === e.from), b = f.graph.nodes.find((x) => x.id === e.to);
    return <div className="rsec"><h4>연결</h4><p><b>{a?.title}</b>의 「{e.port}」 → <b>{b?.title}</b></p><button className="btn sm danger" onClick={deleteSel}>연결 끊기</button></div>;
  }

  if (!n) {
    const st = startOf(f.graph);
    return (
      <>
        <div className="rsec">
          <h4>{f.kind === '모듈' ? '모듈 설정' : '시나리오 설정'}</h4>
          <label className="f">이름<input className="ctl" value={f.name} onChange={(e) => { f.name = e.target.value; markDirty(); emit(); }} /></label>
          {f.kind === '일반' ? (
            <label className="f">시작 인텐트
              <select className="ctl" value={st?.cfg.intent || ''} onChange={(e) => mutate(() => { if (st) st.cfg.intent = e.target.value; })}>
                <option value="">(고르세요)</option>{bot.intents.map((i) => <option key={i.name}>{i.name}</option>)}
              </select>
              <span className="help">고객 문장이 이 인텐트로 나뉘면 이 흐름이 시작됩니다. 예시 문장은 「인텐트」 화면에서 관리합니다.</span>
            </label>
          ) : f.kind === '모듈' ? (
            <>
              <p className="help">모듈 — 다른 시나리오의 「모듈 호출」 노드가 부르고, 종료 노드에서 부른 자리로 돌아갑니다.</p>
              <p className="help">끝나는 결과: {moduleExits(f.id, bot.flows).map((x) => `「${x}」`).join(' ')} — 종료 노드의 「결과 이름」이 부르는 쪽의 출구가 됩니다.</p>
              <p className="help">부르는 곳: {moduleUsers(bot, f.id).map((x) => x.name).join(', ') || '아직 없음'}</p>
            </>
          ) : <p className="help">기본 흐름 — 봇이 정해진 때 부릅니다.</p>}
          {f.kind !== '모듈' && <p className="help">사용 켜기 · 끄기는 시나리오 목록에서 바로 저장됩니다.</p>}
        </div>
        <div className="rsec"><h4>이렇게 만듭니다</h4><ol className="help" style={{ paddingLeft: 16, display: 'grid', gap: 4, margin: 0 }}><li>왼쪽 노드를 누르거나 캔버스로 끌어 놓습니다</li><li>노드 오른쪽의 출구 점을 끌어 다음 노드에 놓습니다</li><li>노드를 누르면 여기서 안쪽 설정을 합니다</li><li>[테스트]로 대화하면 지나가는 노드가 캔버스에 표시됩니다</li><li>[저장]은 초안(MySQL), [공개]는 운영 반영입니다</li></ol></div>
        <div className="rsec"><h4>노드 색</h4><div className="checks"><span><span className="ic cat-talk">말</span> 고객과 대화</span><span><span className="ic cat-flow">분</span> 흐름 제어</span><span><span className="ic cat-link">도</span> 연동</span><span><span className="ic cat-ai">문</span> 문서 검색</span></div></div>
      </>
    );
  }

  const T = TYPES[n.type], c = n.cfg, vars = allVars(f);
  let body: React.ReactNode = null;

  switch (n.type) {
    case 'start':
      body = f.kind === '일반' ? (
        <>
          <label className="f">시작 인텐트
            <select className="ctl" value={c.intent || ''} onChange={(e) => mutate(() => { c.intent = e.target.value; })}><option value="">(고르세요)</option>{bot.intents.map((i) => <option key={i.name}>{i.name}</option>)}</select>
          </label>
          <p className="help">예시 문장: {(bot.intents.find((i) => i.name === c.intent)?.examples || []).slice(0, 4).map((e) => e.text).join(' · ') || '없음'}</p>
          {(bot.intents.find((i) => i.name === c.intent)?.slots || []).length > 0 && <p className="help">슬롯으로 받는 변수: {bot.intents.find((i) => i.name === c.intent)!.slots.map((x) => x.name).join(', ')}</p>}
        </>
      ) : f.kind === '모듈' ? <p className="help">다른 시나리오가 「모듈 호출」 노드로 부르면 여기서 시작합니다.</p> : <p className="help">{c.event} 시작합니다.</p>;
      break;
    case 'message': case 'end': {
      const insert = (key: string) => {
        const ta = taRef.current, tok = `{${key}}`;
        const p = ta?.selectionStart ?? String(c.text || '').length, q = ta?.selectionEnd ?? p;
        mutate(() => { c.text = String(c.text || '').slice(0, p) + tok + String(c.text || '').slice(q); });
        requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(p + tok.length, p + tok.length); });
      };
      body = (
        <>
          {n.type === 'end' && f.kind === '모듈' && (
            <label className="f">결과 이름
              <input className="ctl sm" placeholder="완료" {...text(c.result, (v) => { c.result = v.trim(); })} />
              <span className="help">부르는 쪽 「모듈 호출」 노드의 출구 이름이 됩니다. 같은 이름의 종료 노드는 한 출구로 모입니다.</span>
            </label>
          )}
          <label className="f">{n.type === 'end' ? '마지막 말(비우면 말 없이 끝)' : '봇이 할 말'}<textarea ref={taRef} className="ctl" rows={4} {...text(c.text, (v) => { c.text = v; })} /></label>
          <div><p className="help">눌러서 변수 넣기</p><div className="var-chips">{Object.values(vars).filter((v) => v.type !== 'list').map((v) => <button key={v.key} type="button" title={v.label} onClick={() => insert(v.key)}>{`{${v.key}}`}</button>)}</div></div>
          {n.type === 'message' && (
            <div style={{ display: 'grid', gap: 6 }}>
              <span className="help" style={{ fontWeight: 600 }}>링크 버튼 — 말 아래에 새 창으로 여는 버튼(주소에 {'{변수}'}를 넣을 수 있음, http(s)만)</span>
              {(c.links || []).map((l: { label: string; url: string }, i: number) => (
                <div key={i} className="maprow" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
                  <input className="ctl sm" aria-label={`링크 ${i + 1} 이름`} placeholder="버튼 이름" {...text(l.label, (v) => { c.links[i].label = v; })} />
                  <input className="ctl sm mono" aria-label={`링크 ${i + 1} 주소`} placeholder="https://… 또는 {product_url}" {...text(l.url, (v) => { c.links[i].url = v.trim(); })} />
                  <button className="btn xs" type="button" aria-label={`링크 ${i + 1} 빼기`} onClick={() => mutate(() => { c.links.splice(i, 1); if (!c.links.length) delete c.links; })}>빼기</button>
                </div>
              ))}
              {(c.links || []).some((l: { url: string }) => l.url && !/^(https?:\/\/|\{[a-z_][a-z0-9_]*\})/.test(l.url)) && <p className="tag-err">주소는 http:// · https:// 또는 {'{변수}'}로 시작해야 합니다. 아니면 고객 화면에 버튼이 나오지 않습니다.</p>}
              {(c.links || []).length < 3 && <button className="btn xs" style={{ justifySelf: 'start' }} type="button" onClick={() => mutate(() => { c.links = [...(c.links || []), { label: '자세히 보기', url: '' }]; })}>링크 버튼 추가</button>}
            </div>
          )}
        </>
      );
      break;
    }
    case 'choice':
      body = (
        <>
          <label className="f">질문<textarea className="ctl" rows={2} {...text(c.text, (v) => { c.text = v; })} /></label>
          <div className="f" style={{ display: 'grid', gap: 6 }}>
            <span className="help" style={{ fontWeight: 600 }}>보기 (보기마다 출구가 생깁니다)</span>
            {c.options.map((o: { label: string }, i: number) => (
              <div key={i} style={{ display: 'flex', gap: 4 }}>
                <input className="ctl sm" aria-label={`보기 ${i + 1}`} {...text(o.label, (v) => { renamePort(f, n, o.label, v); o.label = v; })} />
                <div className="mini-btns"><button type="button" aria-label="보기 지우기" onClick={() => mutate((fl) => { fl.graph.edges = fl.graph.edges.filter((e) => !(e.from === n.id && e.port === o.label)); c.options.splice(i, 1); })}>×</button></div>
              </div>
            ))}
            <button className="btn xs" style={{ justifySelf: 'start' }} onClick={() => mutate(() => { let k = c.options.length + 1; while (c.options.some((o: { label: string }) => o.label === '보기 ' + k)) k++; c.options.push({ label: '보기 ' + k }); })}>보기 추가</button>
          </div>
          <label className="f">고른 보기 저장 이름<input className="ctl sm mono" {...text(c.saveTo, (v) => { c.saveTo = v.trim(); })} /></label>
        </>
      );
      break;
    case 'form':
      body = (
        <>
          <div className="row2">
            <label className="f">카드 제목<input className="ctl sm" {...text(c.title, (v) => { c.title = v; })} /></label>
            <label className="f">설명<input className="ctl sm" {...text(c.desc, (v) => { c.desc = v; })} /></label>
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            <span className="help" style={{ fontWeight: 600 }}>입력 항목 — 보이는 조건은 앞 항목의 값으로 고릅니다</span>
            {(c.fields as Field[]).map((fl, i) => <FieldRow key={i} fields={c.fields} fl={fl} i={i} />)}
            <AddField onAdd={(t) => mutate(() => { let k = c.fields.length + 1; while (c.fields.some((x: Field) => x.key === 'field_' + k)) k++; c.fields.push({ key: 'field_' + k, label: FIELD_TYPES[t], type: t, required: true, visible: null, options: ['radio', 'select'].includes(t) ? ['보기 1', '보기 2'] : undefined }); })} />
          </div>
        </>
      );
      break;
    case 'condition':
      body = (
        <>
          <p className="help">위에서부터 차례로 보고, 처음 맞는 분기로 갑니다. 아무것도 맞지 않으면 「그 외」로 갑니다.</p>
          {(c.branches as Branch[]).map((b, bi) => (
            <div key={bi} className="brcard">
              <header>
                <input className="ctl sm" aria-label="분기 이름" {...text(b.name, (v) => { renamePort(f, n, b.name, v); b.name = v; })} />
                <select className="ctl sm" aria-label="만족 방식" value={b.match} onChange={(e) => mutate(() => { b.match = e.target.value as Branch['match']; })}><option value="all">모두 맞으면</option><option value="any">하나라도 맞으면</option></select>
                <div className="mini-btns"><button type="button" aria-label="분기 지우기" onClick={() => mutate((fl) => { fl.graph.edges = fl.graph.edges.filter((e) => !(e.from === n.id && e.port === b.name)); c.branches.splice(bi, 1); })}>×</button></div>
              </header>
              {b.rows.map((r, ri) => <CondRowEditor key={ri} f={f} vars={vars} b={b} r={r} ri={ri} />)}
              <button className="btn xs" style={{ justifySelf: 'start' }} onClick={() => mutate(() => { b.rows.push({ target: '', op: 'eq', value: '' }); })}>조건 추가</button>
              <div className="sentence">{branchSentence(b, vars)}</div>
            </div>
          ))}
          <button className="btn xs" style={{ justifySelf: 'start' }} onClick={() => mutate(() => { let k = c.branches.length + 1; while (c.branches.some((b: Branch) => b.name === '조건 ' + k)) k++; c.branches.push({ name: '조건 ' + k, match: 'all', rows: [{ target: '', op: 'eq', value: '' }] }); })}>분기 추가</button>
        </>
      );
      break;
    case 'tool': {
      const part = partById(c.part);
      body = (
        <>
          {n.missing && (
            <>
              <p className="help tag-err">「{n.missing}」 도구가 API 도구 목록에 없습니다. AI가 지어내지 않고 비워 두었습니다.</p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="btn xs pri" onClick={missingToHandoff}>상담사 연결로 바꾸기</button><button className="btn xs" onClick={() => toast(`개발자에게 「${n.missing}」 도구 등록을 요청했습니다(시안)`)}>도구 등록 요청</button></div>
            </>
          )}
          <label className="f">도구
            <select className="ctl" value={c.part || ''} onChange={(e) => mutate((fl) => {
              const before = portsOf(n); c.part = e.target.value; c.inputs = {};
              const p = partById(e.target.value);
              if (p) {
                const all = allVars(fl), anc = ancestors(fl.graph, n.id);
                p.inputs.forEach((inp) => { const guess = Object.values(all).find((v) => !v.sys && v.from.some((id) => anc.has(id)) && (v.label === inp.label || v.label.includes(inp.label.replace(' 번호', '')))); if (guess) c.inputs[inp.label] = guess.key; });
                if (n.title === '도구 호출') n.title = p.name;
              }
              const after = portsOf(n);
              fl.graph.edges = fl.graph.edges.filter((x) => x.from !== n.id || after.includes(x.port));
              if (p && before.join() !== after.join()) toast('입력은 이름이 맞는 앞 단계 값으로 미리 채웠습니다. 확인해 주세요');
            })}>
              <option value="">(도구 고르기)</option>{allParts().map((p) => <option key={p.id} value={p.id}>{p.name}{p.custom ? '' : ' (예시)'}</option>)}
            </select>
            {part && <span className="help">{part.desc}</span>}
          </label>
          {part && (
            <>
              <div style={{ display: 'grid', gap: 6 }}>
                <span className="help" style={{ fontWeight: 600 }}>입력 연결 — 앞 단계에서 만든 값을 고릅니다</span>
                {part.inputs.map((i) => (
                  <div key={i.label} className="maprow"><span>{i.label}{i.req && <> <span className="req">필수</span></>}</span>
                    <select className="ctl sm" aria-label={`${i.label} 연결`} value={c.inputs?.[i.label] || ''} onChange={(e) => mutate(() => { c.inputs[i.label] = e.target.value; })}>{varOptions(f, vars, { node: n.id, empty: '(연결 안 함)' })}</select>
                  </div>
                ))}
              </div>
              <div><span className="help" style={{ fontWeight: 600 }}>출력 — 자동으로 변수가 됩니다</span>
                <table className="vtable"><tbody>{part.outputs.map((o) => <tr key={o.key}><td>{o.label}</td><td><code>{o.key}</code></td><td>{isRegistered(bot, o.key) ? <span className="chip ok">등록됨</span> : <span className="chip warn">저장 때 등록</span>}</td></tr>)}</tbody></table>
              </div>
              <p className="help">결과 {part.results.map((r) => `「${r}」`).join(' ')}가 각각 출구가 됩니다. 주소·응답 경로·결과 코드는 <button className="linkbtn" onClick={() => go('parts')}>API 도구</button> 화면(개발자 보기)에서 관리합니다.</p>
            </>
          )}
        </>
      );
      break;
    }
    case 'list': {
      const cols = listColumnsOf(c.source);
      body = (
        <>
          <label className="f">목록 원본<select className="ctl sm" value={c.source || ''} onChange={(e) => mutate(() => { c.source = e.target.value; c.columns = listColumnsOf(e.target.value).slice(0, 3).map((x) => x[0]); })}>{varOptions(f, vars, { node: n.id, only: (v) => v.type === 'list' })}</select></label>
          <label className="f">위에 보일 말<input className="ctl sm" {...text(c.title, (v) => { c.title = v; })} /></label>
          <div><span className="help" style={{ fontWeight: 600 }}>보여 줄 칸 (앞의 두 칸이 굵게 보입니다)</span>
            <div className="checks">{cols.length ? cols.map(([k, l]) => <label key={k}><input type="checkbox" checked={(c.columns || []).includes(k)} onChange={(e) => mutate(() => { const set = new Set(c.columns || []); if (e.target.checked) set.add(k); else set.delete(k); c.columns = cols.map((x) => x[0]).filter((x) => set.has(x)); })} /> {l}</label>) : <span className="help">원본을 먼저 고르세요</span>}</div>
          </div>
          <label className="f">고른 항목 저장 이름<input className="ctl sm mono" {...text(c.saveTo, (v) => { c.saveTo = v.trim(); })} /></label>
        </>
      );
      break;
    }
    case 'doc': {
      const docs = knowledgeDocs() ?? [];
      const picked: string[] = c.sources || [];
      const missing = picked.filter((id) => !docs.some((d) => d.id === id && d.live));
      body = (
        <>
          <div><span className="help" style={{ fontWeight: 600 }}>찾을 문서</span>
            <div className="checks">{docs.map((d) => <label key={d.id}><input type="checkbox" checked={picked.includes(d.id)} onChange={(e) => mutate(() => { const set = new Set(picked); if (e.target.checked) set.add(d.id); else set.delete(d.id); c.sources = docs.map((x) => x.id).filter((x) => set.has(x)); })} /> {d.title}{!d.live && <small> (공개 전)</small>}</label>)}</div>
            <span className="help">아무것도 고르지 않으면 공개된 문서 전부에서 찾습니다. 문서는 「지식(문서)」 화면에서 쓰고 공개합니다.</span>
            {missing.length > 0 && <p className="tag-err">없거나 공개 전인 문서를 고르고 있습니다: {missing.join(', ')} — 이대로는 공개할 수 없습니다(서버 검사). 지식 화면에서 공개하거나 빼 주세요.</p>}
          </div>
          <label className="f">근거 기준(뜻이 가까운 정도)
            <select className="ctl sm" value={typeof c.minScore === 'number' ? String(c.minScore) : ''} onChange={(e) => mutate(() => { delete c.threshold; if (e.target.value) c.minScore = Number(e.target.value); else delete c.minScore; })}>
              <option value="">기본(봇 설정)</option>
              {[0.3, 0.4, 0.5, 0.6, 0.7].map((x) => <option key={x} value={String(x)}>{x}</option>)}
            </select>
            <span className="help">가장 가까운 조각의 코사인 유사도가 기준보다 낮으면 모델을 부르지 않고 「근거 없음」 출구로 갑니다. 높일수록 덜 답하고 더 정확합니다. 임베딩 없이 낱말로만 찾을 때(키 없는 모드)는 이 값 대신 낱말 근거 기준으로 봅니다.</span>
            {typeof c.threshold === 'number' && <span className="help">예전 기준값({c.threshold})은 낱말 흉내 검색의 고정 점수 기준이라 새 검색에서는 쓰지 않습니다.</span>}
          </label>
          <p className="help">질문은 고객의 마지막 발화(<code>sys_utterance</code>)를 쓰고, 휴대폰 번호 같은 개인정보는 가린 뒤 보냅니다. 시나리오 중간 질문은 이 노드 없이도 문서로 답하고 하던 단계로 돌아옵니다(테스트에서 확인).</p>
        </>
      );
      break;
    }
    case 'handoff':
      body = (
        <>
          <label className="f">연결 전에 할 말<textarea className="ctl" rows={2} {...text(c.message, (v) => { c.message = v; })} /></label>
          <div><span className="help" style={{ fontWeight: 600 }}>상담사에게 넘길 값</span>
            <div className="checks">{Object.values(vars).filter((v) => !v.sys && v.type !== 'list').map((v) => <label key={v.key}><input type="checkbox" checked={(c.pass || []).includes(v.key)} onChange={(e) => mutate(() => { const set = new Set<string>(c.pass || []); if (e.target.checked) set.add(v.key); else set.delete(v.key); c.pass = [...set]; })} /> {v.label}</label>)}</div>
          </div>
        </>
      );
      break;
    case 'set':
      body = <><label className="f">저장 이름<input className="ctl sm mono" placeholder="예: retry_count" {...text(c.key, (v) => { c.key = v.trim(); })} /></label><label className="f">값 ({'{'}변수{'}'} 사용 가능)<input className="ctl sm" {...text(c.value, (v) => { c.value = v; })} /></label></>;
      break;
    case 'jump':
      body = (
        <label className="f">넘어갈 시나리오
          <select className="ctl" value={c.flow || ''} onChange={(e) => mutate(() => { c.flow = e.target.value; })}><option value="">(고르세요)</option>{bot.flows.filter((x) => x.id !== f.id && x.kind !== '모듈').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <span className="help">지금까지 받은 값은 그대로 가지고 갑니다. 넘어가면 돌아오지 않습니다 — 돌아와야 하면 「모듈 호출」을 쓰세요.</span>
        </label>
      );
      break;
    case 'module': {
      const mods = bot.flows.filter((x) => x.kind === '모듈' && x.id !== f.id), mf = mods.find((x) => x.id === c.module);
      body = (
        <>
          <label className="f">부를 모듈
            <select className="ctl" value={c.module || ''} onChange={(e) => mutate((fl) => {
              const before = portsOf(n, bot.flows); c.module = e.target.value;
              const after = portsOf(n, bot.flows);
              // 모듈을 바꾸면 없어진 출구의 연결을 지운다
              before.filter((p) => !after.includes(p)).forEach((p) => setEdge(fl.graph, n.id, p, null));
            })}>
              <option value="">(모듈 고르기)</option>{mods.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          {mf ? (
            <>
              <p className="help">「{mf.name}」{iga(mf.name)} 끝나면 결과 {moduleExits(mf.id, bot.flows).map((x) => `「${x}」`).join(' ')} 중 하나로 여기에 돌아옵니다. 모듈 안에서 받은 값은 그대로 쓸 수 있습니다.</p>
              {!mf.live && <p className="help tag-err">이 모듈은 아직 공개 전입니다. 모듈을 먼저 공개해야 이 시나리오를 공개할 수 있습니다.</p>}
              <div><button className="btn xs" onClick={() => go('editor', mf.id)}>모듈 열기</button></div>
            </>
          ) : <p className="help">{mods.length ? '여러 시나리오에서 되풀이되는 단계(본인 확인 등)를 모듈로 만들어 두고 부릅니다.' : '아직 모듈이 없습니다. 시나리오 목록의 [새 시나리오] → 「모듈」로 만듭니다.'}</p>}
        </>
      );
      break;
    }
  }

  const ports = portsOf(n, bot.flows);
  return (
    <>
      <div className="rsec">
        <div className="ins-head"><span className={'ic cat-' + T.cat}>{T.icon}</span><input className="ctl" aria-label="노드 이름" {...text(n.title, (v) => { n.title = v; })} /></div>
        <p className="help">{T.desc}</p>
        {n.aiNote && <p className="help" style={{ color: 'var(--new)' }}>AI · {n.aiNote}</p>}
      </div>
      <div className="rsec"><h4>{T.label} 설정</h4>{body}</div>
      <div className="rsec">
        <h4>출구 {ports.length > 0 && <span className="help">캔버스에서 점을 끌어도 됩니다</span>}</h4>
        {ports.length ? ports.map((p) => {
          const e = edgeFrom(f.graph, n.id, p);
          return (
            <div key={p} className="port-row"><span className={'chip ' + TONE_CHIP[portTone(p)]}>{p}</span>
              <select className="ctl sm" aria-label={`${p} 다음 노드`} value={e?.to || ''} onChange={(ev) => mutate((fl) => setEdge(fl.graph, n.id, p, ev.target.value || null))}>
                <option value="">(연결 안 함 · 대화 끝)</option>
                {f.graph.nodes.filter((x) => x.id !== n.id && x.type !== 'start').map((x) => <option key={x.id} value={x.id}>{TYPES[x.type].label} · {x.title}</option>)}
              </select>
            </div>
          );
        }) : <p className="help">{n.type === 'jump' ? '다른 시나리오로 넘어가므로 출구가 없습니다.' : f.kind === '모듈' ? '모듈을 끝내고 부른 자리로 돌아가는 노드라 출구가 없습니다.' : '대화를 끝내는 노드라 출구가 없습니다.'}</p>}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn sm" onClick={dupNode}>복제</button>
        <button className="btn sm danger" onClick={deleteSel} disabled={n.type === 'start'}>지우기</button>
        <button className="btn sm ghost" onClick={() => { ED.tab = 'test'; restartTest('flow'); }}>여기까지 테스트</button>
      </div>
    </>
  );
}

function AddField({ onAdd }: { onAdd: (type: string) => void }) {
  const ref = useRef<HTMLSelectElement>(null);
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <select ref={ref} className="ctl sm" style={{ width: 'auto' }} aria-label="추가할 항목 유형" defaultValue="text">{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <button className="btn xs" onClick={() => onAdd(ref.current?.value || 'text')}>항목 추가</button>
    </div>
  );
}

function FieldRow({ fields, fl, i }: { fields: Field[]; fl: Field; i: number }) {
  // 보이는 조건 대상은 항목 순번으로 고른다 — 저장 이름을 고치는 중에도 선택지가 어긋나지 않게.
  const prev = fields.map((x, k) => ({ ...x, k })).slice(0, i).filter((x) => ['radio', 'select'].includes(x.type));
  const v = fl.visible || { target: '', op: 'eq', value: '' }, t = prev.find((x) => x.key === v.target);
  const targetIndex = t ? String(t.k) : '';
  const move = (d: number) => mutate(() => {
    const j = i + d; if (j < 0 || j >= fields.length) return;
    [fields[i], fields[j]] = [fields[j], fields[i]];
    fields.forEach((x, k) => { if (x.visible && x.visible.target && fields.findIndex((y) => y.key === x.visible!.target) >= k) x.visible = null; });
  });
  return (
    <div className="frow">
      <div className="frow-top">
        <input className="ctl sm" aria-label="항목 이름" {...text(fl.label, (val) => { fl.label = val; })} />
        <select className="ctl sm" aria-label="항목 유형" value={fl.type} onChange={(e) => mutate(() => {
          fl.type = e.target.value;
          if (['radio', 'select'].includes(fl.type) && !(fl.options || []).length) fl.options = ['보기 1', '보기 2'];
          if (!['radio', 'select'].includes(fl.type)) fields.forEach((x) => { if (x.visible && x.visible.target === fl.key) x.visible = null; });
        })}>{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="frow-bot">
        <input className="ctl sm mono" aria-label="저장 이름" title="저장 이름(변수)" {...text(fl.key, (val) => { const old = fl.key; fl.key = val.trim(); fields.forEach((x) => { if (x.visible && x.visible.target === old) x.visible.target = fl.key; }); })} />
        <label><input type="checkbox" checked={!!fl.required} onChange={(e) => mutate(() => { fl.required = e.target.checked; })} /> 필수</label>
        <div className="mini-btns">
          <button type="button" aria-label="위로" onClick={() => move(-1)}>↑</button>
          <button type="button" aria-label="아래로" onClick={() => move(1)}>↓</button>
          <button type="button" aria-label="항목 지우기" onClick={() => mutate(() => { fields.splice(i, 1); })}>×</button>
        </div>
      </div>
      {['radio', 'select'].includes(fl.type) && <input className="ctl sm" aria-label="보기" placeholder="보기를 쉼표로 나눠 적기" {...text((fl.options || []).join(', '), (val) => { fl.options = val.split(',').map((x) => x.trim()).filter(Boolean); })} />}
      {i > 0 && (
        <>
          <div className="vis">
            <select className="ctl sm" aria-label="보이는 조건 대상" value={targetIndex} onChange={(e) => mutate(() => { if (e.target.value === '') fl.visible = null; else { const tt = fields[Number(e.target.value)]; fl.visible = { target: tt.key, op: 'eq', value: (tt.options || [])[0] || '' }; } })}>
              <option value="">항상 보임</option>{prev.map((p) => <option key={p.k} value={String(p.k)}>{p.label}</option>)}
            </select>
            <select className="ctl sm" aria-label="비교" disabled={!t} value={v.op} onChange={(e) => mutate(() => { if (fl.visible) fl.visible.op = e.target.value; })}><option value="eq">같다</option><option value="ne">같지 않다</option></select>
            <select className="ctl sm" aria-label="값" disabled={!t} value={v.value} onChange={(e) => mutate(() => { if (fl.visible) fl.visible.value = e.target.value; })}>{t ? (t.options || []).map((o) => <option key={o}>{o}</option>) : <option>-</option>}</select>
          </div>
          <div className="vsent">{!fl.visible || !fl.visible.target ? '항상 보입니다' : visibleSentence(t ? t.label : v.target, v.op, v.value)}</div>
        </>
      )}
    </div>
  );
}

function CondRowEditor({ f, vars, b, r, ri }: { f: Flow; vars: Record<string, VarInfo>; b: Branch; r: CondRow; ri: number }) {
  const v = vars[r.target], type = v ? v.type : 'text', ops = OPS_BY_TYPE[type] || OPS_BY_TYPE.text;
  return (
    <div className="crow">
      <select className="ctl sm" aria-label="대상" value={r.target} onChange={(e) => mutate(() => { const nv = vars[e.target.value]; r.target = e.target.value; r.op = (OPS_BY_TYPE[nv ? nv.type : 'text'] || OPS_BY_TYPE.text)[0]; r.value = nv && nv.options ? nv.options[0] : ''; })}>{varOptions(f, vars, { empty: '(대상)' })}</select>
      <select className="ctl sm" aria-label="비교" value={r.op} onChange={(e) => mutate(() => { r.op = e.target.value; })}>{ops.map((o) => <option key={o} value={o}>{OPS[o]}</option>)}</select>
      {noValue(r.op) ? <span className="help">값 없음</span>
        : v && v.options ? <select className="ctl sm" aria-label="값" value={r.value} onChange={(e) => mutate(() => { r.value = e.target.value; })}><option value="">(고르세요)</option>{v.options.map((o) => <option key={o}>{o}</option>)}</select>
          : <input className="ctl sm" aria-label="값" placeholder="값" inputMode={type === 'number' ? 'numeric' : 'text'} {...text(r.value, (val) => { r.value = val; })} />}
      <div className="mini-btns"><button type="button" aria-label="조건 지우기" onClick={() => mutate(() => { b.rows.splice(ri, 1); })}>×</button></div>
    </div>
  );
}

