'use client';

// 버튼 선택 노드의 보기 목록 — 보기 줄마다 [더 보기]로 동의어 · 엔터티 값 · 설명 · 대답 표시를 펼친다(명세 자유발화_분기 2-1 · 9-2).
import { useState } from 'react';
import { armUndo, markDirty, mutate } from '@/lib/actions';
import { edgeFrom } from '@/lib/graph';
import { CHOICE_LIMITS, answerTakenBy, entityTakenBy, linkableEntities, optionSummary, synAddError, synClashes, tidyOption, type ChoiceOption } from '@/lib/choiceEdit';
import { ED, emit, toast } from '@/lib/store';
import type { Entity, Flow, GNode } from '@/lib/types';

const ELSE = '그 외';
const renamePort = (f: Flow, n: GNode, from: string, to: string) => { f.graph.edges.forEach((e) => { if (e.from === n.id && e.port === from) e.port = to; }); };
/** 글자 칸 — Inspector 의 text() 와 같은 방식(칸에 들어갈 때 되돌리기 지점 하나) */
const text = (value: string | undefined, set: (v: string) => void) => ({
  value: value ?? '',
  onFocus: () => { ED.undoArmed = true; },
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { armUndo(); set(e.target.value); markDirty(); emit(); },
});

export function ChoiceOptions({ f, n, entities }: { f: Flow; n: GNode; entities: Entity[] }) {
  const c = n.cfg;
  const options = c.options as ChoiceOption[];
  const [open, setOpen] = useState<Record<string, number | null>>({});
  const openAt = open[n.id] ?? null;
  const toggle = (i: number) => setOpen((o) => ({ ...o, [n.id]: o[n.id] === i ? null : i }));
  const elseLinked = !!edgeFrom(f.graph, n.id, ELSE);

  return (
    <>
      <div className="f" style={{ display: 'grid', gap: 6 }}>
        <span className="help" style={{ fontWeight: 600 }}>보기 (보기마다 출구가 생깁니다)</span>
        {options.map((o, i) => {
          const sum = optionSummary(o, entities);
          return (
            <div key={i} className="chopt">
              <div className="chopt-row">
                <input className="ctl sm" aria-label={`보기 ${i + 1}`} {...text(o.label, (v) => { renamePort(f, n, o.label, v); o.label = v; })} />
                <button type="button" className="btn xs" aria-expanded={openAt === i} aria-label={`보기 ${i + 1} 더 보기`} onClick={() => toggle(i)}>{openAt === i ? '접기' : '더 보기'}</button>
                <div className="mini-btns"><button type="button" aria-label="보기 지우기" onClick={() => { setOpen((x) => ({ ...x, [n.id]: null })); mutate((fl) => { fl.graph.edges = fl.graph.edges.filter((e) => !(e.from === n.id && e.port === o.label)); options.splice(i, 1); }); }}>×</button></div>
              </div>
              {openAt !== i && sum && <div className="chopt-sum">{sum}</div>}
              {openAt === i && <OptionMore options={options} i={i} entities={entities} />}
            </div>
          );
        })}
        <button className="btn xs" style={{ justifySelf: 'start' }} onClick={() => mutate(() => { let k = options.length + 1; while (options.some((o) => o.label === '보기 ' + k)) k++; options.push({ label: '보기 ' + k }); })}>보기 추가</button>
      </div>
      <div className="f">
        <label className="chopt-switch">
          <span className="switch"><input type="checkbox" aria-label="못 고른 말은 「그 외」로 먼저" checked={!!c.elseFirst} disabled={!c.elseFirst && !elseLinked}
            onChange={(e) => mutate(() => { if (e.target.checked) c.elseFirst = true; else c.elseFirst = false; })} /><span /></span>
          <span>못 고른 말은 「그 외」로 먼저</span>
        </label>
        <p className="help">보기를 고르지 못한 말이 물음꼴이 아니면 문서 답을 찾지 않고 「그 외」 출구로 갑니다. 물음(「수수료 얼마예요?」)은 지금처럼 문서로 답합니다.</p>
        {!elseLinked && (c.elseFirst
          ? <p className="help warn-text">「그 외」 출구가 비어 있어 이 설정이 쓰이지 않습니다</p>
          : <p className="help">「그 외」 출구에 선을 이어야 켤 수 있습니다.</p>)}
      </div>
    </>
  );
}

function OptionMore({ options, i, entities }: { options: ChoiceOption[]; i: number; entities: Entity[] }) {
  const o = options[i];
  const [word, setWord] = useState('');
  const clashes = synClashes(options, i);
  const linkable = linkableEntities(entities);
  const ent = o.entity?.id ? entities.find((e) => e.id === o.entity!.id) : undefined;

  const addSyn = () => {
    const err = synAddError(o, word);
    if (err === '') return;
    if (err) { toast(err); return; }
    mutate(() => { o.syn = [...(o.syn || []), word.trim()]; });
    setWord('');
  };
  const set = (fn: () => void) => mutate(() => { fn(); tidyOption(o); });

  return (
    <div className="chopt-more">
      <div className="f">
        <span className="help" style={{ fontWeight: 600 }}>동의어 <small>({(o.syn || []).length}/{CHOICE_LIMITS.syn})</small></span>
        {(o.syn || []).length > 0 && (
          <div className="chopt-chips">
            {(o.syn || []).map((s, k) => (
              <span key={k} className={'chip' + (clashes.has(s) ? ' err' : '')} title={clashes.has(s) ? '다른 보기와 겹칩니다' : undefined}>
                {s}<button type="button" className="chip-x" aria-label={`동의어 「${s}」 지우기`} onClick={() => set(() => { o.syn!.splice(k, 1); })}>×</button>
              </span>
            ))}
          </div>
        )}
        <div className="chopt-row2">
          <input className="ctl sm" aria-label="동의어 더하기" placeholder="같은 뜻 말을 적고 Enter" maxLength={CHOICE_LIMITS.synLen} value={word}
            onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addSyn(); } }} />
          <button type="button" className="btn xs" onClick={addSyn}>더하기</button>
        </div>
      </div>
      <div className="f">
        <span className="help" style={{ fontWeight: 600 }}>엔터티 값</span>
        <div className="chopt-row2 two">
          <select className="ctl sm" aria-label="엔터티" value={o.entity?.id || ''} onChange={(e) => set(() => { o.entity = e.target.value ? { id: e.target.value, value: '' } : undefined; })}>
            <option value="">(잇지 않음)</option>
            {linkable.map((e) => <option key={e.id} value={e.id}>@{e.name}</option>)}
            {o.entity?.id && !ent && <option value={o.entity.id}>(지운 엔터티)</option>}
          </select>
          <select className="ctl sm" aria-label="대표값" value={o.entity?.value || ''} disabled={!o.entity?.id} onChange={(e) => set(() => { if (o.entity) o.entity.value = e.target.value; })}>
            <option value="">(대표값)</option>
            {(ent?.values || []).map((v) => {
              const by = entityTakenBy(options, i, ent!.id, v.value);
              return <option key={v.value} value={v.value} disabled={!!by}>{v.value}{by ? ` (「${by}」에 이어짐)` : ''}</option>;
            })}
            {o.entity?.value && !ent?.values.some((v) => v.value === o.entity!.value) && <option value={o.entity.value}>{o.entity.value} (없는 값)</option>}
          </select>
        </div>
        <p className="help">{linkable.length ? '이 값이나 그 동의어를 말하면 이 보기를 고릅니다. 엔터티의 동의어를 여기 다시 적지 않아도 됩니다.' : '봇에 목록 엔터티가 없습니다. 엔터티 화면에서 먼저 만드세요(날짜 · 숫자 같은 기본 엔터티는 이을 수 없습니다).'}</p>
      </div>
      <label className="f">설명 <small className="help">({(o.desc || '').length}/{CHOICE_LIMITS.desc}, 고객에게 보이지 않음)</small>
        <input className="ctl sm" maxLength={CHOICE_LIMITS.desc} placeholder="비슷한 말을 고를 때만 씁니다" {...text(o.desc, (v) => { o.desc = v; })} onBlur={() => { if (o.desc !== undefined && !o.desc.trim()) { delete o.desc; markDirty(); emit(); } }} />
      </label>
      <div className="f">
        <span className="help" style={{ fontWeight: 600 }}>짧은 대답으로 받기</span>
        <div className="chopt-answer" role="radiogroup" aria-label="짧은 대답으로 받기">
          {([['', '받지 않음'], ['yes', '「네」로 받기'], ['no', '「아니요 · 다음에」로 받기']] as const).map(([v, label]) => {
            const by = v ? answerTakenBy(options, i, v) : null;
            return (
              <label key={v} title={by ? `「${by}」 보기가 이미 씁니다` : undefined}>
                <input type="radio" name={`ans-${i}`} checked={(o.answer || '') === v} disabled={!!by}
                  onChange={() => set(() => { o.answer = v || undefined; })} /> {label}{by && <small className="help"> (「{by}」)</small>}
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
