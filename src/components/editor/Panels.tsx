'use client';

// 편집기 오른쪽 탭: 테스트 · 문제 · 변수 · AI
import { aiAnswer, aiFix, aiGenerate, chat, gotoNode, registerContext, registerFlowContexts, restartTest, testSession } from '@/lib/actions';
import { AI_EXAMPLES, aiQuestions } from '@/lib/ai';
import { TYPES, partById } from '@/lib/catalog';
import { allVars, isRegistered, problems, varsUsed } from '@/lib/rules';
import { testableNodes } from '@/lib/preview';
import { ED, curBot, curFlow, emit, flowById, selNode } from '@/lib/store';
import type { Problem } from '@/lib/types';
import { ChatInput, ChatLog, QuickButtons, ToolSegs, Trace } from '../Chat';

export function TestPanel() {
  const f = curFlow()!, t = testSession(), v = t.view;
  // 부르는 모듈 · 넘어가는 시나리오의 도구까지 — 「본인 확인」 모듈 안의 「회원 찾기」가 실패하는 경우도 여기서 시험한다
  const reachable = testableNodes(f, curBot().flows);
  const parts = [...new Set(reachable.filter((n) => n.type === 'tool' && partById(n.cfg.part)).map((n) => String(n.cfg.part)))];
  const hasHandoff = reachable.some((n) => n.type === 'handoff');
  let cur = '-';
  const at = v?.debug.at;
  if (at) {
    const fl = flowById(at.flow), n = fl && fl.graph.nodes.find((x) => x.id === at.node);
    if (fl && n) cur = `${fl.name} › ${n.title}`;
  }
  const vars = Object.entries(v?.debug.vars || {});
  return (
    <>
      <div className="rsec">
        <h4>테스트 <span className="sp" />
          <div className="seg">
            <button type="button" aria-pressed={ED.testFrom === 'flow'} onClick={() => restartTest('flow')}>이 흐름부터</button>
            <button type="button" aria-pressed={ED.testFrom === 'bot'} onClick={() => restartTest('bot')}>봇 처음부터</button>
          </div>
        </h4>
        <p className="help">저장하지 않은 초안을 대화 실행 서비스의 엔진으로 돌립니다(고객 대화와 같은 엔진). 지금 있는 노드가 캔버스에 표시됩니다. 휴대폰 인증번호는 문자를 보내지 않고 폼 아래에 보여 줍니다.</p>
        <div className="chatbox"><ChatLog t={t} /><QuickButtons t={t} onRestart={() => restartTest()} /><ChatInput t={t} placeholder="메시지를 입력하세요" label="테스트 메시지" /></div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn xs" onClick={() => restartTest()}>처음부터</button>
          <button className="btn xs" disabled={t.busy || !t.id} onClick={() => chat.say(t, '취소 수수료 있어요?')}>중간 질문</button>
          <button className="btn xs" disabled={t.busy || !t.id} onClick={() => chat.say(t, '오늘 점심 뭐 먹지?')}>근거 없는 말</button>
          <label className="checks"><input type="checkbox" checked={ED.debug} onChange={(e) => { ED.debug = e.target.checked; emit(); }} /> 디버그</label>
        </div>
      </div>
      {(parts.length > 0 || hasHandoff) && (
        <div className="rsec"><h4>시험 상황 <span className="help">도구가 돌려줄 결과 · 다음 입력부터</span></h4><ToolSegs parts={parts} withHandoff={hasHandoff} /></div>
      )}
      {ED.debug && (
        <div className="rsec">
          <h4>디버그 <span className="help">지나간 노드와 변수</span></h4>
          <p className="help">지금 노드: <b>{cur}</b>{v?.wait ? ' · 고객 입력 기다림' : v?.ended ? ' · 대화 끝' : ''}</p>
          <table className="vtable">
            <thead><tr><th>변수</th><th>값</th></tr></thead>
            <tbody>
              {vars.length ? vars.map(([k, val]) => <tr key={k}><td><code>{k}</code></td><td>{Array.isArray(val) ? `목록 ${val.length}건` : String(val)}</td></tr>)
                : <tr><td colSpan={2}>없음</td></tr>}
            </tbody>
          </table>
          <span className="help" style={{ fontWeight: 600 }}>지나온 길</span>
          <Trace t={t} />
        </div>
      )}
    </>
  );
}

const LEVEL: Record<Problem['level'], [string, string]> = { err: ['오류', 'err'], warn: ['확인', 'warn'], info: ['안내', 'info'] };

export function ProblemsPanel() {
  const f = curFlow()!, ps = problems(f, curBot());
  const errs = ps.filter((p) => p.level === 'err').length;
  const group = (lv: Problem['level']) => {
    const xs = ps.filter((p) => p.level === lv);
    if (!xs.length) return null;
    const [word, cls] = LEVEL[lv];
    return (
      <div className="rsec" key={lv}>
        <h4>{word} <span className={'chip ' + cls}>{xs.length}</span></h4>
        <div className="plist">
          {xs.map((p, k) => <button key={k} type="button" className="pitem" onClick={() => gotoNode(p.node)}><span className={'chip ' + cls}>{word}</span><span>{p.text}</span></button>)}
        </div>
        {lv === 'info' && xs.some((p) => p.ctx) && <button className="btn xs" style={{ justifySelf: 'start' }} onClick={registerFlowContexts}>모두 지금 등록</button>}
      </div>
    );
  };
  return (
    <>
      <div className="rsec">
        <h4>검사 결과</h4>
        <p className="help">{errs ? `오류 ${errs}건은 공개 전에 고쳐야 합니다. 누르면 그 노드로 갑니다.` : '오류가 없습니다. 「확인」은 공개를 막지 않지만 대화가 그 자리에서 끝날 수 있는 곳입니다.'}</p>
      </div>
      {group('err')}{group('warn')}{group('info')}
    </>
  );
}

export function VarsPanel() {
  const f = curFlow()!, bot = curBot(), vars = allVars(f);
  const used: Record<string, string[]> = {};
  f.graph.nodes.forEach((n) => varsUsed(n).forEach((u) => { (used[u.key] = used[u.key] || []).push(n.title); }));
  const title = (id: string) => f.graph.nodes.find((n) => n.id === id)?.title || '?';
  return (
    <div className="rsec">
      <h4>이 흐름의 변수 <span className="chip">{Object.keys(vars).length}</span></h4>
      <p className="help">노드가 만든 출력은 따로 만들 필요 없이 변수가 됩니다. 등록하지 않은 이름은 저장할 때 함께 등록할 수 있습니다.</p>
      <table className="vtable">
        <thead><tr><th>이름</th><th>만드는 곳</th><th>쓰는 곳</th><th /></tr></thead>
        <tbody>
          {Object.values(vars).map((v) => (
            <tr key={v.key}>
              <td><code>{v.key}</code><br /><small>{v.label}</small></td>
              <td><small>{v.sys ? '시스템' : v.outer ? `부르는 곳에서 옴 · ${v.outer.flows.map((x) => `「${x}」`).join(', ')}${v.outer.missing.length ? ` (「${v.outer.missing.join('」 · 「')}」에는 없음)` : ''}` : v.from.map(title).join(', ')}</small></td>
              <td><small>{(used[v.key] || []).join(', ') || '-'}</small></td>
              <td>{v.sys || v.outer ? null : isRegistered(bot, v.key) ? <span className="chip ok">등록</span> : <button className="btn xs" onClick={() => registerContext(v.key)}>등록</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LOG_MARK: Record<string, string> = { ok: '✓', err: '!', warn: '?', stop: '■' };

export function AiPanel() {
  const f = curFlow()!, qs = aiQuestions(f), sel = selNode();
  return (
    <>
      <div className="rsec mark">
        <h4>말로 만들기 <span className="chip new">제안</span></h4>
        <p className="help">만들 시나리오를 문장으로 적으면 등록된 API 도구만 써서 노드를 만들고 검증합니다. 지금 시나리오를 바꾸므로 ⌘/Ctrl+Z로 되돌릴 수 있습니다.</p>
        <textarea className="ctl" rows={4} aria-label="요청 문장" value={ED.aiPrompt} onChange={(e) => { ED.aiPrompt = e.target.value; emit(); }} />
        <div className="var-chips">{AI_EXAMPLES.map(([label, text]) => <button key={label} type="button" onClick={() => { ED.aiPrompt = text; emit(); }}>{label}</button>)}</div>
        <button className="btn sm pri" style={{ justifySelf: 'start' }} disabled={ED.aiBusy || !ED.aiPrompt.trim()} onClick={() => void aiGenerate(ED.aiPrompt)}>{ED.aiBusy ? '만드는 중…' : '초안 만들기'}</button>
        {ED.aiLog.length > 0 && <ol className="glog">{ED.aiLog.map(([kind, text], k) => <li key={k} className={kind}><span className="d">{LOG_MARK[kind]}</span><span>{text}</span></li>)}</ol>}
      </div>
      {qs.length > 0 && (
        <div className="rsec">
          <h4>정해 주세요 <span className="chip warn">{qs.length}</span></h4>
          <p className="help">AI가 정하지 않은 예외 출구입니다. 고르면 바로 노드를 만들거나 이어 붙입니다.</p>
          {qs.map(({ n, p }) => (
            <div key={n.id + p} className="qrow2">
              <b>「{n.title}」 → {p}</b>
              <select className="ctl sm" aria-label={`${n.title} ${p} 처리`} value="" onChange={(e) => aiAnswer(n.id, p, e.target.value)}>
                <option value="">고르세요</option><option value="handoff">상담사 연결로 보내기</option><option value="retry">앞의 입력 다시 받기</option><option value="end">안내하고 끝내기</option>
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="rsec">
        <h4>선택한 노드 고치기</h4>
        {sel ? (
          <>
            <p className="help">고칠 노드: <b>{sel.title}</b> ({TYPES[sel.type].label})</p>
            <textarea className="ctl" rows={2} aria-label="고칠 내용" placeholder="예: 법인이면 담당자 휴대폰도 받아 줘 / 목록 앞에 취소 수수료 안내를 넣어 줘" value={ED.fixText} onChange={(e) => { ED.fixText = e.target.value; emit(); }} />
            <button className="btn sm" style={{ justifySelf: 'start' }} disabled={!ED.fixText.trim()} onClick={aiFix}>고치기</button>
            {ED.fixMsg && <p className="help">{ED.fixMsg}</p>}
          </>
        ) : <p className="help">캔버스에서 노드를 먼저 고르세요.</p>}
      </div>
    </>
  );
}
