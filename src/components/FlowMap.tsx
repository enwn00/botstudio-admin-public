'use client';

// 흐름 지도(4-F A) — 목록(A1: 부르는 것 · 부르는 곳 · 넘어가는 곳)과 그림(A2). 상자를 누르면 편집기로. 봇 테스트로 지나간 흐름에는 불이 들어온다(B16).
import { useEffect, useState } from 'react';
import { go, settingsView } from '@/lib/actions';
import { api } from '@/lib/api';
import { BT } from '@/lib/botTest';
import { edgePath } from '@/lib/edgePath';
import { flowLinks } from '@/lib/flowLinks';
import { MAP, MAP_LANE_MAX, flowMap } from '@/lib/flowMap';
import { draftFlows } from '@/lib/preview';
import { curBot } from '@/lib/store';
import { BotTestBar } from './BotTest';
import { PageHead } from './PageHead';

export default function FlowMapPage() {
  const bot = curBot();
  const links = flowLinks(bot);
  const name = (id: string) => bot.flows.find((f) => f.id === id)?.name ?? `(없는 흐름 ${id})`;
  const menus = settingsView()?.intro.menus ?? [];
  const sig = menus.map((m) => m.say).join('\n');
  const [intro, setIntro] = useState<{ label: string; flowId: string }[]>([]);
  useEffect(() => {
    let alive = true;
    const says = sig ? sig.split('\n') : [];
    if (!says.length) return;
    api.classify(bot.id, { flows: draftFlows(bot), texts: says })
      .then(({ results }) => { if (alive) setIntro(results.flatMap((r, i) => (r.flowId ? [{ label: says[i], flowId: r.flowId }] : []))); })
      .catch(() => { /* 인트로 입구 화살표만 빠진다 */ });
    return () => { alive = false; };
    // 봇 · 메뉴 말이 바뀔 때만 다시 나눈다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot.id, sig]);
  const map = flowMap(links, intro);
  const at = Object.fromEntries(map.boxes.map((b) => [b.id, b]));
  const lit = new Set(BT.fromMap ? BT.flowsSeen : []);

  return (
    <div className="pg">
      <PageHead title="흐름 지도" group="만들기" desc="흐름이 서로 어떻게 부르고 넘어가는지 봅니다. 상자를 누르면 편집기로 갑니다. 테스트 대화로 지나간 흐름에는 불이 들어옵니다." />
      <BotTestBar fromMap />
      <div className="fm-wrap">
        <svg className="fm" width={map.width} height={map.height} viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="흐름 지도">
          <defs><marker id="fm-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker></defs>
          {map.edges.map((e, i) => {
            const a = at[e.from], b = at[e.to];
            const d = edgePath({ x: a.x + MAP.w, y: a.y + MAP.h / 2 }, { x: b.x - 2, y: b.y + MAP.h / 2 }, Math.max(a.y, b.y) + MAP.h + Math.min(MAP_LANE_MAX, i % 3 * 6));
            return <path key={i} className={'fm-e ' + e.kind} d={d} markerEnd="url(#fm-arr)"><title>{e.label || e.kind}</title></path>;
          })}
          {map.boxes.map((b) => {
            const entry = b.id.startsWith('@');
            return (
              <g key={b.id} className={'fm-b' + (entry ? ' entry' : '') + (b.off ? ' off' : '') + (lit.has(b.id) ? ' lit' : '')} transform={`translate(${b.x},${b.y})`}
                tabIndex={entry ? undefined : 0} role={entry ? undefined : 'link'} aria-label={entry ? undefined : `${b.label} 편집`}
                onClick={entry ? undefined : () => go('editor', b.id)} onKeyDown={entry ? undefined : (e) => { if (e.key === 'Enter') go('editor', b.id); }}>
                <rect width={MAP.w} height={MAP.h} rx={8} />
                <text x={10} y={18} className="k">{b.kind}{b.off ? ' · 꺼짐' : ''}</text>
                <text x={10} y={35}>{b.label.length > 14 ? b.label.slice(0, 13) + '…' : b.label}</text>
              </g>
            );
          })}
        </svg>
        <p className="help">실선: 모듈 부름 · 점선: 넘어감 · 굵은 선: 입구. 보관한 흐름은 빠집니다.</p>
      </div>
      <div className="table-wrap">
        <table className="out">
          <thead><tr><th>흐름</th><th>입구</th><th>이 흐름이 부르는 것</th><th>이 흐름을 부르는 곳</th><th>넘어가는 곳</th><th className="num">상담사</th></tr></thead>
          <tbody>
            {links.filter((l) => !l.archived).map((l) => (
              <tr key={l.id} className={lit.has(l.id) ? 'fm-lit' : undefined}>
                <td><button type="button" className="linkish" onClick={() => go('editor', l.id)}><b>{l.name}</b></button> <small>{l.kind}{l.active ? '' : ' · 꺼짐'}</small></td>
                <td>{l.entry ? ('intent' in l.entry ? `인텐트 ${l.entry.intent}` : `이벤트 ${l.entry.event}`) : '—'}</td>
                <td>{l.calls.map((c) => `${name(c.flow)}(${c.via})`).join(', ') || '—'}</td>
                <td>{l.calledBy.map((c) => `${name(c.flow)}(${c.via})`).join(', ') || '—'}</td>
                <td>{l.jumpsTo.map((j) => `${name(j.flow)}(${j.via})`).join(', ') || '—'}{l.broken.length > 0 && <span className="tag-err"> 없는 흐름 {l.broken.length}</span>}</td>
                <td className="num">{l.handoffs || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
