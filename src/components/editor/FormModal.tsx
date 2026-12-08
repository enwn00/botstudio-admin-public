'use client';

// 입력 폼 설정 창 — 왼쪽은 ① 화면 설정 ② 입력 항목(아코디언 · 탭: 기본 / 선택지 / 연동 · 조건) ③ 제출 시 검증(API 도구), 오른쪽은 실행 서비스가 그린 고객 화면 미리보기와 「저장되는 것」.
// [편집 완료]는 노드에 넣고 닫기만 한다(서버 저장은 편집기의 [저장]). [변경 취소]는 열 때의 값으로 되돌린다.
import { useState } from 'react';
import { FIELD_TYPES, SAMPLE_TOOLS, apiToolOf } from '@/lib/catalog';
import { CHECK_DEFAULTS, CHOICE_TYPES, DATE_FORMATS, EMPTY_TEXT, FORM_LIMITS, IDV_SAVES, MASKS_BY_TYPE, PICK_TYPES, multiRange, VERIFY_DEFAULTS, derivedVars, formCfgErrors, formSpec, keepVars, stepOfKeys, type FormField, type FormSpec } from '@/lib/form';
import { defaultTemplate, LAYOUT_LABELS } from '@/lib/list';
import { openFormListEdit } from '@/lib/listEdit';
import { api, type AddressProbe, type OptionsProbe, type ToolProbe } from '@/lib/api';
import { FM, applyChoices, shiftStep, cancelFormEdit, choicesText, commitFormEdit, formPreview, formSummaryOf, pickSourceTool, readChoiceLines, setFormDraft, toApiSource, toManualChoices, type FieldTab } from '@/lib/formEdit';
import { MASK_LABELS, type MaskType } from '@/lib/mask';
import { allVars } from '@/lib/rules';
import { TREE_LIMITS, checkSlotLabel, putCheckPath, putPath, slotLabel, treeRows, type CheckSlot, type PathSlot } from '@/lib/sourcePath';
import { S, curBot, curFlow, emit } from '@/lib/store';
import { stepIndex } from '@/components/form/steps';
import SettingsModal, { PreviewPane } from './SettingsModal';

type Raw = Record<string, unknown>;
const DATE_EMPTY = '고를 수 있는 날짜가 없어요.';

/** 미리보기의 폼 메시지에 지금 고르고 있는 표시 방식을 입힌다 — 저장 전에도 시트 모양으로 보이게 */
function withDisplay(state: typeof formPreview.state, c: Raw): typeof formPreview.state {
  const display = c.display === 'sheet' ? 'sheet' : 'card', open = c.open === 'auto' ? 'auto' : 'button';
  const steps = display === 'sheet' ? rawSteps(c).map((x) => ({ title: String(x.title ?? ''), desc: String(x.desc ?? ''), keys: stepKeys(x) })) : [];
  const step = steps.length ? { steps, step: 0 } : { steps: undefined, step: undefined };
  return { ...state, messages: state.messages.map((m) => (m.type === 'form' ? { ...m, display, open, ...step } : m)) };
}

const rawSteps = (c: Raw): Raw[] => (Array.isArray(c.steps) ? c.steps.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []) as Raw[];
const stepKeys = (x: Raw): string[] => (Array.isArray(x.keys) ? x.keys.filter((k): k is string => typeof k === 'string') : []);
/** 단계마다 항목 이름을 폼 항목 차례로 맞추고, 없는 항목 · 앞 단계에 이미 든 항목은 뺀다(항목 이동 · 삭제 · 이름 바꾸기 뒤) */
function syncSteps(d: Raw) {
  if (!Array.isArray(d.steps)) return;
  const order = (Array.isArray(d.fields) ? d.fields : []).map((x: Raw) => String(x.key));
  const seen = new Set<string>();
  for (const x of rawSteps(d)) {
    const mine = new Set(stepKeys(x));
    x.keys = order.filter((k: string) => mine.has(k) && !seen.has(k));
    (x.keys as string[]).forEach((k) => seen.add(k));
  }
}
/** 항목 한 개를 j 단계로 옮긴다(다른 단계에서는 뺀다) */
export function putInStep(d: Raw, key: string, j: number) {
  rawSteps(d).forEach((x, i) => { x.keys = stepKeys(x).filter((k) => k !== key); if (i === j) (x.keys as string[]).push(key); });
  syncSteps(d);
}
const OPS: [string, string][] = [['eq', '이 값이면'], ['ne', '이 값이 아니면'], ['in', '그중 하나면'], ['not_empty', '값이 있으면'], ['empty', '비어 있으면']];
/** 여러 개 고르기 항목을 보는 조건 — 포함은 고른 값 단위(「re」는 「red」에 들어 있지 않다) */
const MULTI_VIS_OPS: [string, string][] = [['contains', '고른 것 중에 있음'], ['not_contains', '고른 것 중에 없음'], ['not_empty', '하나라도 골랐으면'], ['empty', '고르지 않았으면']];

export default function FormModal() {
  const f = curFlow();
  if (!f) return null;
  const c = FM.draft;
  const raws: Raw[] = Array.isArray(c.fields) ? c.fields : [];
  const spec = formSpec(c);
  const errors = formCfgErrors(c, `「${FM.title}」`);
  const set = (i: number, fn: (r: Raw) => void) => setFormDraft((d) => fn(d.fields[i]));
  const move = (i: number, by: number) => setFormDraft((d) => { const j = i + by; if (j < 0 || j >= d.fields.length) return; [d.fields[i], d.fields[j]] = [d.fields[j], d.fields[i]]; FM.openIdx = FM.openIdx === i ? j : FM.openIdx; FM.choiceText = {}; FM.stash = {}; syncSteps(d); });
  const remove = (i: number) => setFormDraft((d) => { d.fields.splice(i, 1); FM.openIdx = -1; FM.choiceText = {}; FM.stash = {}; syncSteps(d); });
  const add = () => setFormDraft((d) => {
    d.fields = Array.isArray(d.fields) ? d.fields : [];
    let k = d.fields.length + 1;
    while (d.fields.some((x: Raw) => x.key === `field_${k}`)) k++;
    d.fields.push({ key: `field_${k}`, label: '항목', type: 'text', required: true, visible: null });
    FM.openIdx = d.fields.length - 1; FM.tab = 'basic';
  });

  const sheet = c.display === 'sheet';
  const steps = sheet ? rawSteps(c) : [];
  const at = steps.length ? stepIndex(steps.map((x) => ({ title: '', desc: '', keys: stepKeys(x) })), spec.fields.map((x) => x.key)) : {};
  const openKey = spec.fields[FM.openIdx]?.key;
  const formStep = !steps.length ? undefined : FM.openStep >= 0 ? FM.openStep : openKey !== undefined ? at[openKey] : undefined;
  return (
    <SettingsModal title={`입력 폼 설정 · ${FM.title}`} summary={formSummaryOf(c)} onCancel={cancelFormEdit} onDone={commitFormEdit} saved={c} limitBytes={FORM_LIMITS.cfgBytes} errors={errors}
      onImport={(cfg) => (!Array.isArray(cfg.fields) ? '입력 폼 설정 창에서 복사한 설정이 아닙니다(입력 항목이 없음).' : (setFormDraft((d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, cfg); FM.openIdx = -1; FM.choiceText = {}; FM.stash = {}; }), null))}
      preview={<PreviewPane state={withDisplay(formPreview.state, c)} formStep={formStep} empty="입력 항목을 넣으면 고객에게 보일 폼이 여기에 보입니다." note={<> 미리보기의 [확인]은 보내지 않습니다 — 인증 · 저장은 테스트 탭에서 확인합니다.</>} />}>

      <section className="lm-sec" aria-labelledby="fm-s1">
        <h3 id="fm-s1"><span className="no">1</span>화면 설정</h3>
        <div className="lm-inline">
          <label className="f" style={{ flex: 1 }}>폼 제목<input className="ctl sm" value={String(c.title ?? '')} onChange={(e) => setFormDraft((d) => { d.title = e.target.value; })} /></label>
          <label className="f">확인 버튼 문구<input className="ctl sm" placeholder="확인" maxLength={FORM_LIMITS.submitLabel} value={String(c.submitLabel ?? '')} onChange={(e) => setFormDraft((d) => { d.submitLabel = e.target.value; })} /></label>
        </div>
        <label className="f">안내 문구(선택)<input className="ctl sm" value={String(c.desc ?? '')} onChange={(e) => setFormDraft((d) => { d.desc = e.target.value; })} /></label>
        <div className="lm-inline">
          <span className="f">표시 방식
            <span className="seg" role="group" aria-label="표시 방식">
              {([['card', '카드'], ['sheet', '전체 화면 시트']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={(c.display === 'sheet' ? 'sheet' : 'card') === k} onClick={() => setFormDraft((d) => { if (k === 'sheet') d.display = 'sheet'; else { delete d.display; delete d.open; } })}>{label}</button>)}
            </span>
          </span>
          {c.display === 'sheet' && (
            <span className="f">열리는 방식
              <span className="seg" role="group" aria-label="열리는 방식">
                {([['button', '버튼을 누르면'], ['auto', '바로']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={(c.open === 'auto' ? 'auto' : 'button') === k} onClick={() => setFormDraft((d) => { if (k === 'auto') d.open = 'auto'; else delete d.open; })}>{label}</button>)}
              </span>
            </span>
          )}
        </div>
        {!sheet && rawSteps(c).length > 0 && <p className="err">단계는 전체 화면 시트에서만 쓸 수 있습니다 — 시트로 돌리거나 「단계와 입력 항목」을 다시 나누세요.</p>}
        {c.display === 'sheet' && <p className="help">채팅에는 입구 카드([작성하기])가 보이고, 누르면 채팅창 전체를 덮는 시트로 엽니다. 닫기(×)는 잠시 닫기라 적은 값이 남고, [취소]는 「그만둘까요?」를 물은 뒤 「나가기」 출구로 갑니다.{c.open === 'auto' ? ' 「바로」는 폼이 처음 보일 때 한 번만 자동으로 엽니다.' : ''}</p>}
        <label className="chk"><input type="checkbox" checked={c.echo !== false} onChange={(e) => setFormDraft((d) => { d.echo = e.target.checked; })} /> 낸 값을 고객 말풍선으로 남기기 <span className="help">— 끄면 「입력을 마쳤어요」 카드만 남습니다. 가린 항목은 가린 값으로 남습니다</span></label>
        <label className="chk"><input type="checkbox" checked={c.sayToSubmit === true} onChange={(e) => setFormDraft((d) => { d.sayToSubmit = e.target.checked; })} /> 「네 보내 주세요」 같은 말로도 보내기 <span className="help">— 끄면(기본) 고객이 [확인]을 눌러야 보냅니다. 켜도 빈 칸 · 오류 검사는 [확인]을 누른 것과 같습니다</span></label>
      </section>

      <section className="lm-sec" aria-labelledby="fm-s2">
        <h3 id="fm-s2"><span className="no">2</span>{sheet ? '단계와 입력 항목' : '입력 항목'} <span className="help" style={{ fontWeight: 400 }}>{spec.fields.length} / {FORM_LIMITS.fields}개 · 누르면 펼칩니다</span></h3>
        {sheet && <StepsBlock c={c} spec={spec} at={at} />}
        <div className="fm-list">
          {spec.fields.map((fl, i) => <FieldCard key={i} i={i} fl={fl} raw={raws[i]} fields={spec.fields} set={(fn) => set(i, fn)} move={move} remove={remove} />)}
        </div>
        {spec.fields.length < FORM_LIMITS.fields && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={add}>+ 입력 항목 추가</button>}
      </section>

      <section className="lm-sec" aria-labelledby="fm-s3">
        <h3 id="fm-s3"><span className="no">3</span>제출 시 검증 <span className="help" style={{ fontWeight: 400 }}>선택 — {steps.length ? '마지막 [저장]을 누르면 단계 검증 뒤에' : '[확인]을 누르면'} API 도구로 낸 값을 확인합니다</span></h3>
        <CheckFields k={spec.check} raw={(c.check && typeof c.check === 'object' ? c.check : {}) as Raw} write={(fn) => setFormDraft((d) => fn(d))} inputKeys={spec.fields.map((x) => x.key)} msgFields={spec.fields} />
      </section>
    </SettingsModal>
  );
}

function FieldCard({ i, fl, raw, fields, set, move, remove }: { i: number; fl: FormField; raw: Raw; fields: FormField[]; set: (fn: (r: Raw) => void) => void; move: (i: number, by: number) => void; remove: (i: number) => void }) {
  const open = FM.openIdx === i;
  const pick = CHOICE_TYPES.includes(fl.type);
  const earlierPicks = fields.slice(0, i).filter((x) => PICK_TYPES.includes(x.type));
  const chips = [FIELD_TYPES[fl.type] ?? fl.type, fl.required ? '필수' : '', fl.visible ? '조건부' : '', fl.parent ? '상위값 연동' : '', fl.source ? 'API' : '', fl.mask ? `마스킹${fl.keepRaw ? '·원본' : ''}` : '', fl.echoHide ? '말풍선 가림' : '', fl.type === 'phone_verify' ? `인증 ${fl.verify.tries}회` : '', fl.type === 'list' && fl.list ? TAP_LABELS[fl.list.tap] : '', fl.type === 'checkbox' ? multiChip(fl) : ''].filter(Boolean);
  const srcLabel = pick || fl.type === 'date' ? '선택지' : fl.type === 'address' ? '주소 찾기' : fl.type === 'list' ? '목록' : '';
  const tabs: [FieldTab, string][] = [['basic', '기본'], ...(srcLabel ? [['choices', srcLabel] as [FieldTab, string]] : []), ...(i > 0 ? [['link', '연동 · 조건'] as [FieldTab, string]] : [])];
  const tab = tabs.some(([k]) => k === FM.tab) ? FM.tab : 'basic';
  return (
    <div className={'fm-item' + (open ? ' open' : '')}>
      <div className="fm-head">
        <button type="button" className="fm-toggle" aria-expanded={open} onClick={() => { FM.openIdx = open ? -1 : i; FM.tab = 'basic'; emit(); }}>
          <span className="fm-no">{i + 1}</span><b>{fl.label || '(이름 없음)'}</b>
          {chips.map((x) => <span key={x} className="chip">{x}</span>)}<span className="chip brand">{`{${fl.key}}`}</span>
        </button>
        <div className="mini-btns">
          <button type="button" aria-label={`${i + 1}번째 항목 위로`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" aria-label={`${i + 1}번째 항목 아래로`} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button type="button" aria-label={`${i + 1}번째 항목 지우기`} onClick={() => remove(i)}>×</button>
        </div>
      </div>
      {open && (
        <div className="fm-body">
          <div className="seg" role="group" aria-label="항목 설정">
            {tabs.map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { FM.tab = k; emit(); }}>{label}</button>)}
          </div>
          {tab === 'basic' && <BasicTab fl={fl} raw={raw} set={set} />}
          {tab === 'choices' && <ChoicesTab i={i} fl={fl} raw={raw} fields={fields} set={set} />}
          {tab === 'link' && <LinkTab fl={fl} raw={raw} earlier={fields.slice(0, i)} earlierPicks={earlierPicks} set={set} />}
        </div>
      )}
    </div>
  );
}

function BasicTab({ fl, raw, set }: { fl: FormField; raw: Raw; set: (fn: (r: Raw) => void) => void }) {
  const masks = MASKS_BY_TYPE[fl.type] ?? [];
  const vars = [...derivedVars(fl), ...keepVars({ fields: [fl] })];
  const steps = FM.draft.display === 'sheet' ? rawSteps(FM.draft) : [];
  const stepOf = steps.findIndex((x) => stepKeys(x).includes(fl.key));
  return (
    <div className="fm-tab">
      <div className="lm-inline">
        <label className="f" style={{ flex: 1 }}>표시명<input className="ctl sm" maxLength={FORM_LIMITS.label + 10} value={fl.label} onChange={(e) => set((r) => { r.label = e.target.value; })} /></label>
        <label className="f">종류
          <select className="ctl sm" value={fl.type} onChange={(e) => set((r) => {
            const t = e.target.value; r.type = t;
            if (CHOICE_TYPES.includes(t) && !Array.isArray(r.options) && !Array.isArray(r.choices)) r.options = ['보기 1', '보기 2'];
            // 여러 개 고르기는 직접 입력한 보기만 — API 출처 · 개수는 그 항목에서만 쓴다
            if (t === 'checkbox') delete r.source; else { delete r.min; delete r.max; }
            // 목록 · 본인인증은 자기 설정만 쓴다 — 다른 유형으로 바꾸면 그 설정을 뺀다(저장 검사가 「… 항목만 쓸 수 있습니다」를 내지 않게)
            if (t === 'list') { if (!r.list) r.list = newFormList(); delete r.options; delete r.choices; delete r.parent; delete r.hint; } else delete r.list;
            if (t === 'idv') { if (!r.idv) r.idv = { button: '본인인증하기', save: {} }; delete r.mask; delete r.keepRaw; delete r.required; delete r.hint; } else delete r.idv;
            if (r.mask && !(MASKS_BY_TYPE[t] ?? []).includes(String(r.mask))) { delete r.mask; delete r.keepRaw; }
          })}>
            {Object.entries(FIELD_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="lm-inline">
        <label className="f" style={{ flex: 1 }}>저장 이름(변수)<VarPicker value={fl.key} onChange={(v) => { const old = fl.key; set((r) => { r.key = v; }); setFormDraft((d) => { rawSteps(d).forEach((x) => { x.keys = stepKeys(x).map((k) => (k === old ? v : k)); }); syncSteps(d); }); }} /></label>
        {steps.length > 0 && (
          <label className="f">단계
            <select className="ctl sm" value={stepOf} onChange={(e) => setFormDraft((d) => putInStep(d, fl.key, Number(e.target.value)))}>
              {stepOf < 0 && <option value={-1}>고르지 않음(마지막 단계)</option>}
              {steps.map((x, j) => <option key={j} value={j}>{j + 1}단계{x.title ? ` · ${String(x.title)}` : ''}</option>)}
            </select>
          </label>
        )}
        {!['consent', 'phone_verify', 'list', 'idv'].includes(fl.type) && <label className="f" style={{ flex: 1 }}>흐린 안내(선택)<input className="ctl sm" maxLength={FORM_LIMITS.hint} value={fl.hint} onChange={(e) => set((r) => { r.hint = e.target.value; })} /></label>}
      </div>
      {fl.type === 'idv' && <IdvFields fl={fl} set={set} />}
      {fl.type !== 'phone_verify' && fl.type !== 'idv' && <label className="chk"><input type="checkbox" checked={fl.required} onChange={(e) => set((r) => { r.required = e.target.checked; })} /> 필수 {fl.type === 'consent' && <span className="help">— 동의해야 낼 수 있습니다</span>}</label>}
      {fl.type === 'checkbox' && <MultiCount fl={fl} raw={raw} set={set} />}
      {fl.type === 'text' && <label className="f" style={{ maxWidth: 200 }}>최대 글자 수<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.value} value={raw.maxLength === undefined ? '' : Number(raw.maxLength)} placeholder={`${FORM_LIMITS.value}`} onChange={(e) => set((r) => { if (e.target.value === '') delete r.maxLength; else r.maxLength = Math.trunc(Number(e.target.value)); })} /></label>}
      {fl.type === 'number' && (
        <div className="lm-inline">
          <label className="f">자릿수 최소<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.digits} value={fl.digits?.min ?? ''} onChange={(e) => set((r) => { const d = (r.digits ?? {}) as Raw; if (e.target.value === '') delete d.min; else d.min = Math.trunc(Number(e.target.value)); r.digits = d; if (d.min === undefined && d.max === undefined) delete r.digits; })} /></label>
          <label className="f">최대<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.digits} value={fl.digits?.max ?? ''} onChange={(e) => set((r) => { const d = (r.digits ?? {}) as Raw; if (e.target.value === '') delete d.max; else d.max = Math.trunc(Number(e.target.value)); r.digits = d; if (d.min === undefined && d.max === undefined) delete r.digits; })} /></label>
          <span className="help">붙여 넣은 기호(-)는 지우고 숫자만 받습니다</span>
        </div>
      )}
      {fl.type === 'date' && fl.source && <span className="help">고를 수 있는 날은 API 가 정합니다([선택지] 탭).</span>}
      {fl.type === 'date' && !fl.source && (
        <div className="seg" role="group" aria-label="고를 수 있는 날">
          {([['future', '오늘부터'], ['any', '지난 날도']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={fl.range === k} onClick={() => set((r) => { if (k === 'future') delete r.range; else r.range = k; })}>{label}</button>)}
        </div>
      )}
      {fl.type === 'phone_verify' && (
        <div className="lm-inline">
          <label className="f">틀려도 되는 횟수<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.tries} value={fl.verify.tries} onChange={(e) => set((r) => { r.verify = { ...((r.verify ?? {}) as Raw), tries: Math.trunc(Number(e.target.value)) }; })} /></label>
          <label className="f">유효 시간(분)<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.ttlMin} value={fl.verify.ttlMin} onChange={(e) => set((r) => { r.verify = { ...((r.verify ?? {}) as Raw), ttlMin: Math.trunc(Number(e.target.value)) }; })} /></label>
          <label className="f">다시 받기 간격(초)<input className="ctl sm" type="number" min={0} max={FORM_LIMITS.resendSec} value={fl.verify.resendSec} onChange={(e) => set((r) => { r.verify = { ...((r.verify ?? {}) as Raw), resendSec: Math.trunc(Number(e.target.value)) }; })} /></label>
          <span className="help">기본 {VERIFY_DEFAULTS.tries}회 · {VERIFY_DEFAULTS.ttlMin}분 · {VERIFY_DEFAULTS.resendSec}초. 정한 횟수만큼 틀리면 「인증 3회 실패」 출구로 갑니다(출구 이름은 그대로)</span>
        </div>
      )}
      {masks.length > 0 && (
        <div className="lm-inline">
          <label className="f">마스킹
            <select className="ctl sm" value={fl.mask} onChange={(e) => set((r) => { if (e.target.value) r.mask = e.target.value; else { delete r.mask; delete r.keepRaw; } })}>
              <option value="">가리지 않음</option>
              {masks.map((k) => <option key={k} value={k}>{MASK_LABELS[k as MaskType]}</option>)}
            </select>
          </label>
          {fl.mask && <label className="chk"><input type="checkbox" checked={fl.keepRaw} onChange={(e) => set((r) => { if (e.target.checked) r.keepRaw = true; else delete r.keepRaw; })} /> 원본도 보관</label>}
          {fl.mask && <span className="help">{fl.keepRaw ? `원본이 {${fl.key}} 에 남아 대화 기록에도 보입니다. 가린 값은 {${fl.key}_masked}.` : `{${fl.key}} 에는 가린 값만 들어가고 원문은 어디에도 남지 않습니다.`}</span>}
        </div>
      )}
      {fl.type !== 'idv' && fl.type !== 'consent' && (
        <div className="lm-inline">
          <label className="chk"><input type="checkbox" checked={fl.echoHide} onChange={(e) => set((r) => { if (e.target.checked) r.echoHide = true; else delete r.echoHide; })} /> 말풍선에서 가림</label>
          <span className="help">폼을 낸 뒤 고객 말풍선에 「{fl.label || '이름'} ●●●●」로 보입니다. 변수 · 도구에는 낸 값이 그대로 들어갑니다(사번 · 휴대폰 뒤 4자리 같은 확인용 칸).</span>
        </div>
      )}
      <div className="fm-vars" aria-label="저장되는 변수">
        <span className="help" style={{ fontWeight: 600 }}>저장되는 변수</span>
        <span><code>{`{${fl.key}}`}</code> {fl.type === 'idv' ? '인증을 마치면 「예」' : fl.type === 'list' ? '고른 줄의 저장값 칸' : fl.type === 'consent' ? '예 · 아니오' : fl.type === 'checkbox' ? '고른 저장값들(쉼표로 이음, 보기 순서)' : PICK_TYPES.includes(fl.type) ? '저장값' : fl.mask && !fl.keepRaw ? '가린 값' : fl.type === 'date' ? '「11/29(일)」 꼴' : '적은 값'}</span>
        {vars.map((v) => <span key={v.key}><code>{`{${v.key}}`}</code> {v.label}</span>)}
      </div>
    </div>
  );
}

/** 칩 — 「2~3개」 · 「2개 이상」 · 「3개까지」 */
function multiChip(fl: FormField): string {
  const { min, max } = multiRange(fl);
  return max ? (min ? (min === max ? `${min}개` : `${min}~${max}개`) : `${max}개까지`) : min > 1 ? `${min}개 이상` : '';
}

/** 여러 개 고르기의 개수 — 비우면 최소 0(필수면 1) · 최대 제한 없음 */
function MultiCount({ fl, raw, set }: { fl: FormField; raw: Raw; set: (fn: (r: Raw) => void) => void }) {
  const num = (k: 'min' | 'max') => (raw[k] === undefined || raw[k] === null ? '' : Number(raw[k]));
  const put = (k: 'min' | 'max', v: string) => set((r) => { if (v === '') delete r[k]; else r[k] = Math.trunc(Number(v)); });
  const { min, max } = multiRange(fl), n = fl.choices.length;
  return (
    <div className="lm-inline">
      <label className="f">최소 개수<input className="ctl sm" type="number" min={0} max={n || FORM_LIMITS.options} value={num('min')} placeholder={fl.required ? '1' : '0'} onChange={(e) => put('min', e.target.value)} /></label>
      <label className="f">최대 개수<input className="ctl sm" type="number" min={1} max={n || FORM_LIMITS.options} value={num('max')} placeholder="제한 없음" onChange={(e) => put('max', e.target.value)} /></label>
      <span className="help">{max ? (min === max ? `정확히 ${min}개` : `${min}~${max}개`) : `${min}개 이상`} 고르게 합니다{fl.required ? '(필수라 최소 1개)' : '(필수가 아니면 하나도 안 골라도 됩니다)'}. 저장값에는 쉼표를 쓸 수 없습니다.</span>
    </div>
  );
}

function ChoicesTab({ i, fl, raw, fields, set }: { i: number; fl: FormField; raw: Raw; fields: FormField[]; set: (fn: (r: Raw) => void) => void }) {
  if (fl.type === 'address') return <AddressSearchTab i={i} raw={raw} set={set} />;
  if (fl.type === 'list') return <ListTab i={i} fl={fl} raw={raw} fields={fields} set={set} />;
  const stash = (FM.stash[i] ||= {});
  if (fl.type === 'date') {
    // 날짜 출처 — 모든 날짜(달력 · 말로 적기) / API 도구(받은 날짜만). API 로 바꾸면 「지난 날도」는 보지 않는다
    return (
      <div className="fm-tab">
        <div className="seg" role="group" aria-label="날짜 출처">
          <button type="button" aria-pressed={!fl.source} onClick={() => fl.source && set((r) => { stash.source = r.source; delete r.source; })}>모든 날짜</button>
          <button type="button" aria-pressed={!!fl.source} onClick={() => !fl.source && set((r) => { r.source = stash.source ?? { tool: '', inputs: {}, list: '', value: '' }; })}>API 도구</button>
        </div>
        {fl.source ? <SourceTab i={i} fl={fl} raw={raw} fields={fields} set={set} date /> : <p className="help">고객은 달력에서 고르거나 「내일」 · 「12월 3일」처럼 말로 적습니다. 지난 날을 받을지는 [기본] 탭에서 정합니다.</p>}
      </div>
    );
  }
  const origin = fl.type === 'checkbox' ? null : (
    <div className="seg" role="group" aria-label="보기 출처">
      <button type="button" aria-pressed={!fl.source} onClick={() => fl.source && set((r) => toManualChoices(r, stash))}>직접 입력</button>
      <button type="button" aria-pressed={!!fl.source} onClick={() => !fl.source && set((r) => toApiSource(r, stash))}>API 도구</button>
    </div>
  );
  if (fl.source) return <div className="fm-tab">{origin}<SourceTab i={i} fl={fl} raw={raw} fields={fields} set={set} /></div>;
  const parent = fl.parent ? fields.find((x) => x.key === fl.parent) : undefined;
  // 상위가 API 로 보기를 불러오면 상위값을 미리 알 수 없다 — 적은 상위값을 견주지 않는다
  const parentValues = parent ? (parent.source ? 'any' : parent.choices.map((c) => c.value)) : null;
  const text = FM.choiceText[i] ?? choicesText(fl);
  const read = readChoiceLines(text, parentValues);
  const cols = fl.columns;
  return (
    <div className="fm-tab">
      {origin}
      <label className="f">보기 — 한 줄에 하나{parent ? `, 「상위값|표시명」 또는 「상위값|표시명|저장값」(상위: ${parent.label} — ${parentValues === 'any' ? 'API 로 불러오는 항목이라 저장값을 그대로 적어 주세요' : parentValues!.join(' · ')})` : ', 「표시명」 또는 「표시명|저장값」'}
        <textarea className="ctl mono" rows={Math.min(10, Math.max(3, text.split('\n').length + 1))} spellCheck={false} value={text}
          onChange={(e) => { FM.choiceText[i] = e.target.value; set((r) => applyChoices(r, readChoiceLines(e.target.value, parentValues))); }} />
      </label>
      {read.errors.length > 0 && <ul className="fm-errs" role="alert">{read.errors.map((e) => <li key={e.line}>{e.line}번째 줄: {e.text}</li>)}</ul>}
      <p className="help">보기 {read.choices.length}개{fl.type === 'checkbox' ? ` · 고른 저장값들은 {${fl.key}}(쉼표로 이음), 표시명들은 {${fl.key}_label}, 개수는 {${fl.key}_count}` : read.labeled ? ` · 표시명은 {${fl.key}_label}, 저장값은 {${fl.key}}` : ` · 고른 보기가 {${fl.key}} 에`}. 틀린 줄은 지우지 않고 남겨 두며, 고칠 때까지 보기에 넣지 않습니다.</p>
      {(fl.type === 'radio' || fl.type === 'checkbox') && (
        <>
          <div className="seg" role="group" aria-label="버튼 배치">
            {[0, 1, 2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={cols === n} onClick={() => set((r) => { if (n) r.columns = n; else delete r.columns; })}>{n ? `한 줄에 ${n}개` : '자동'}</button>)}
          </div>
          {cols > 1 && Array.isArray(raw.choices) && (
            <div className="lm-inline">
              <span className="help">한 줄 전체로:</span>
              {fl.choices.map((ch, j) => <label key={ch.value + j} className="chk"><input type="checkbox" checked={!!ch.wide} onChange={(e) => set((r) => { const list = r.choices as Raw[]; if (e.target.checked) list[j].wide = true; else delete list[j].wide; })} /> {ch.label}</label>)}
            </div>
          )}
          {cols > 1 && !Array.isArray(raw.choices) && <p className="help">한 줄 전체는 보기를 「표시명|저장값」으로 적은 항목에서 고를 수 있습니다.</p>}
        </>
      )}
    </div>
  );
}

/** 보기를 API 도구로 불러오는 설정 — 도구, 도구 입력마다 넣을 앞 항목 · 변수, 응답 경로 셋, 0건 문구, [시험 호출] */
function SourceTab({ i, fl, raw, fields, set, date = false, forList = false }: { i: number; fl: FormField; raw: Raw; fields: FormField[]; set: (fn: (r: Raw) => void) => void; date?: boolean; forList?: boolean }) {
  const bot = curBot(), f = curFlow();
  const k = fl.source!;
  const own = bot?.tools ?? [];
  const found = k.tool ? apiToolOf(k.tool, own) : undefined;
  const setSrc = (fn: (s: Raw) => void) => set((r) => { r.source = r.source && typeof r.source === 'object' && !Array.isArray(r.source) ? r.source : {}; fn(r.source as Raw); });
  // 도구에 넘길 수 있는 것: 앞 항목(가리는 항목은 빼고 — 원문이 화면 · 바깥으로 오가지 않게) · 앞에서 만든 변수
  const earlier = fields.slice(0, i).filter((x) => !x.mask && x.type !== 'phone_verify' && x.type !== 'bizno');
  const flowVars = f ? Object.values(allVars(f)).filter((v) => !v.sys && !fields.some((x) => x.key === v.key || derivedVars(x).some((d) => d.key === v.key))).map((v) => v.key).sort() : [];
  const parent = fl.parent ? fields.find((x) => x.key === fl.parent) : undefined;
  const missingParent = !!parent && !Object.values(k.inputs).includes(parent.key);
  const [probe, setProbe] = useState<{ busy: boolean; result?: OptionsProbe; error?: string }>({ busy: false });
  const [tries, setTries] = useState<Record<string, string>>({});
  // 응답 보기에서 키를 누르면 마지막으로 커서를 둔 경로 칸에 넣는다
  const [slot, setSlot] = useState<PathSlot | null>(null);
  const pick = (path: string) => { if (slot) setSrc((s) => putPath(s, slot, path)); else void navigator.clipboard?.writeText(path); };
  const ok = k.ok ?? { path: '', value: '' };
  const setOk = (part: 'path' | 'value', v: string) => setSrc((s) => { const next = { ...ok, [part]: v }; if (next.path || next.value) s.ok = next; else delete s.ok; });
  const setKeep = (fn: (rows: { path: string; key: string }[]) => void) => setSrc((s) => { const rows = k.keep.map((x) => ({ ...x })); fn(rows); if (rows.length) s.keep = rows; else delete s.keep; });
  const runProbe = async () => {
    setProbe({ busy: true });
    try {
      const inputs = Object.fromEntries((found?.tool.inputs ?? []).map((x) => [x.label, tries[x.label] ?? '']).filter(([, v]) => v !== ''));
      const result = await api.previewOptions(S.botId, { field: raw, fields: Array.isArray(FM.draft.fields) ? FM.draft.fields : [], inputs });
      setProbe({ busy: false, result });
    } catch (e) { setProbe({ busy: false, error: e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.' }); }
  };
  return (
    <>
      <label className="f">API 도구
        <select className="ctl sm" value={k.tool} onChange={(e) => { const id = e.target.value; setProbe({ busy: false }); setSrc((s) => pickSourceTool(s, apiToolOf(id, own)?.tool, id)); }}>
          <option value="">(고르세요)</option>
          {own.length > 0 && <optgroup label="등록한 API 도구">{own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
          <optgroup label="예시 API 도구(흉내 응답)">{SAMPLE_TOOLS.filter((t) => !own.some((o) => o.id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
        </select>
      </label>
      {k.tool && !found && <p className="err">도구 「{k.tool}」가 이 봇의 API 도구에 없습니다.</p>}
      {found && <p className="help">{found.sample ? `예시 API 도구 — 바깥으로 나가지 않는 흉내 응답입니다. ${found.tool.desc}` : found.tool.raw ? '이 도구에는 고객이 고른 값이 그대로 전달됩니다(API 도구 화면의 「원본 보내기」).' : '개인정보는 가려서 보냅니다. 원본이 필요하면 API 도구 화면에서 「원본 보내기」를 켜세요.'}</p>}
      {found && found.tool.inputs.length > 0 && (
        <div className="fm-check-grid">
          {found.tool.inputs.map((x) => (
            <label key={x.label} className="f"><span>{x.label}{x.req && <> <span className="req">필수</span></>}</span>
              <select className="ctl sm" value={k.inputs[x.label] ?? ''} onChange={(e) => setSrc((s) => { const inputs = (s.inputs && typeof s.inputs === 'object' ? s.inputs : {}) as Raw; if (e.target.value) inputs[x.label] = e.target.value; else delete inputs[x.label]; s.inputs = inputs; })}>
                <option value="">넘기지 않음</option>
                {earlier.length > 0 && <optgroup label="이 폼의 앞 항목">{earlier.map((p) => <option key={p.key} value={p.key}>{p.label} ({p.key})</option>)}</optgroup>}
                {flowVars.length > 0 && <optgroup label="앞에서 만든 변수">{flowVars.map((key) => <option key={key} value={key}>{key}</option>)}</optgroup>}
              </select>
            </label>
          ))}
        </div>
      )}
      {missingParent && <p className="err" role="alert">「{fl.label}」은 상위 항목 「{parent!.label}」을 API 입력에 넣어야 합니다</p>}
      <div className="lm-inline">
        <label className="f" style={{ flex: 1 }}>목록 위치(응답 경로)<input className="ctl sm mono" placeholder="예: data.items — 비우면 응답 전체" maxLength={FORM_LIMITS.sourcePath} value={k.list} onFocus={() => setSlot('list')} onChange={(e) => setSrc((s) => { s.list = e.target.value.trim(); })} /></label>
        {!forList && <label className="f" style={{ flex: 1 }}>{date ? '날짜 경로' : '저장값 경로'}<input className="ctl sm mono" placeholder={date ? '예: date' : '예: code'} maxLength={FORM_LIMITS.sourcePath} value={k.value} onFocus={() => setSlot('value')} onChange={(e) => setSrc((s) => { s.value = e.target.value.trim(); })} /></label>}
        {forList ? null : date ? (
          <label className="f">날짜 형식
            <select className="ctl sm" value={k.dateFormat || 'YYYY-MM-DD'} onChange={(e) => setSrc((s) => { if (e.target.value === 'YYYY-MM-DD') delete s.dateFormat; else s.dateFormat = e.target.value; })}>
              {DATE_FORMATS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        ) : <label className="f" style={{ flex: 1 }}>표시명 경로<input className="ctl sm mono" placeholder="비우면 저장값" maxLength={FORM_LIMITS.sourcePath} value={k.label} onFocus={() => setSlot('label')} onChange={(e) => setSrc((s) => { s.label = e.target.value.trim(); })} /></label>}
      </div>
      <div className="lm-inline">
        <label className="f" style={{ flex: 1 }}>성공 조건(선택) — 응답 경로<input className="ctl sm mono" placeholder="예: result.code" maxLength={FORM_LIMITS.sourcePath} value={ok.path} onFocus={() => setSlot('ok')} onChange={(e) => setOk('path', e.target.value.trim())} /></label>
        <label className="f" style={{ flex: 1 }}>값<input className="ctl sm mono" placeholder="예: 0000" maxLength={100} value={ok.value} onChange={(e) => setOk('value', e.target.value)} /></label>
      </div>
      <p className="help">성공 조건을 비우면 2xx 이고 목록이 배열이면 성공으로 봅니다. 적으면 응답 전체에서 그 경로 값이 이 값과 같을 때만 성공입니다.</p>
      {!forList && <div className="fm-keep" role="group" aria-label="함께 저장할 값">
        <span className="help" style={{ fontWeight: 600 }}>함께 저장할 값(선택) — 고른 줄에서 함께 꺼내 저장합니다</span>
        {k.keep.map((x, j) => (
          <div key={j} className="lm-inline">
            <label className="f" style={{ flex: 1 }}>줄 안 경로<input className="ctl sm mono" placeholder="예: tel" maxLength={FORM_LIMITS.sourcePath} value={x.path} onFocus={() => setSlot(`keep:${j}`)} onChange={(e) => setKeep((rows) => { rows[j].path = e.target.value.trim(); })} /></label>
            <label className="f" style={{ flex: 1 }}>저장 이름(변수)<VarPicker value={x.key} onChange={(v) => setKeep((rows) => { rows[j].key = v; })} /></label>
            <button type="button" className="btn xs ghost" style={{ alignSelf: 'end' }} aria-label={`함께 저장할 값 ${j + 1}번째 지우기`} onClick={() => { setKeep((rows) => { rows.splice(j, 1); }); setSlot(null); }}>삭제</button>
          </div>
        ))}
        <button type="button" className="btn xs" style={{ justifySelf: 'start' }} disabled={k.keep.length >= FORM_LIMITS.keep} onClick={() => setKeep((rows) => { rows.push({ path: '', key: '' }); })}>+ 추가{k.keep.length >= FORM_LIMITS.keep ? ` (${FORM_LIMITS.keep}개까지)` : ''}</button>
        <span className="help">도구 응답 값이 가리지 않고 그대로 저장됩니다. 고객 개인정보를 돌려주는 도구에는 쓰지 마세요.</span>
      </div>}
      {forList ? <p className="help">고객이 앞 항목을 다 채우면 목록을 불러옵니다(폼 하나에서 {FORM_LIMITS.remoteCalls}번까지). 줄에서 꺼낼 칸은 [목록 설정 열기]에서, 저장값 · 표시값 · 함께 저장할 값은 아래에서 고릅니다. 시험 호출은 테스트 탭에서 합니다.</p> : <>
      <label className="f">0건일 때 문구(선택)<input className="ctl sm" maxLength={FORM_LIMITS.emptyText} placeholder={date ? DATE_EMPTY : EMPTY_TEXT} value={k.emptyText} onChange={(e) => setSrc((s) => { if (e.target.value) s.emptyText = e.target.value; else delete s.emptyText; })} /></label>
      {date ? <p className="help">고객이 앞 항목을 다 고르면 날짜를 불러옵니다. 받은 날짜만 달력에서 진하게 누를 수 있고, 못 읽는 줄 · 겹친 날짜는 버립니다({FORM_LIMITS.remoteDates}개까지). 저장은 {`{${fl.key}}`}(「11/29(일)」 꼴) · {`{${fl.key}_iso}`}.</p> : <p className="help">고객이 앞 항목을 다 고르면 보기를 불러옵니다(폼 하나에서 {FORM_LIMITS.remoteCalls}번 · {FORM_LIMITS.remoteRows}개까지). 저장값은 {`{${fl.key}}`}, 표시명은 {`{${fl.key}_label}`} 에 들어갑니다. 오른쪽 미리보기에는 불러온 보기가 보이지 않습니다 — 아래 [시험 호출]이나 테스트 탭에서 확인합니다.</p>}

      </>}
      {found && !forList && (
        <div className="fm-probe">
          <span className="help" style={{ fontWeight: 600 }}>시험 호출 — 시험 값은 저장하지 않습니다{found.sample ? '' : '. 등록 도구는 저장된 설정으로 부릅니다'}</span>
          {found.tool.inputs.length > 0 && (
            <div className="lm-inline">
              {found.tool.inputs.map((x) => <label key={x.label} className="f" style={{ flex: 1 }}>{x.label}<input className="ctl sm" value={tries[x.label] ?? ''} placeholder="시험 값" onChange={(e) => setTries({ ...tries, [x.label]: e.target.value })} /></label>)}
            </div>
          )}
          <button type="button" className="btn xs" style={{ justifySelf: 'start' }} disabled={probe.busy} onClick={() => void runProbe()}>{probe.busy ? '부르는 중…' : '시험 호출'}</button>
          {probe.error && <p className="err" role="alert">{probe.error}</p>}
          {probe.result && <ProbeResult r={probe.result} />}
          {probe.result?.body !== undefined && <BodyTree body={probe.result.body} cut={!!probe.result.bodyCut} status={probe.result.status} slotName={slot ? slotLabel(slot) : null} onPick={pick} />}
        </div>
      )}
    </>
  );
}

const TAP_LABELS = { select: '고르기만', submit: '누르면 이동', next: '누르면 다음 단계' } as const;
/** 새 목록 항목 — 직접 입력 두 줄 · 기본 틀 · 「이름」 칸을 저장값으로 */
function newFormList(): Raw {
  const fields = [{ key: 'name', label: '이름', type: 'text' as const }, { key: 'desc', label: '설명', type: 'text' as const }];
  return { from: 'manual', fields, rows: [{ name: '항목 1', desc: '설명 1' }, { name: '항목 2', desc: '설명 2' }], layout: 'vertical', ...defaultTemplate('vertical', fields), value: 'name', tap: 'select' };
}

/** 목록 항목 — 출처(직접 입력 · 목록 변수 · API), [목록 설정 열기](칸 · 줄 · 틀), 저장값 · 표시값 · 함께 저장할 값, 누르면 동작, 0건 문구 */
function ListTab({ i, fl, raw, fields, set }: { i: number; fl: FormField; raw: Raw; fields: FormField[]; set: (fn: (r: Raw) => void) => void }) {
  const f = curFlow();
  const k = fl.list;
  const stash = (FM.stash[i] ||= {});
  if (!k) return <div className="fm-tab"><button type="button" className="btn xs" onClick={() => set((r) => { r.list = newFormList(); })}>목록 설정 만들기</button></div>;
  const setList = (fn: (l: Raw) => void) => set((r) => { r.list = r.list && typeof r.list === 'object' && !Array.isArray(r.list) ? r.list : {}; fn(r.list as Raw); });
  const listVars = f ? Object.values(allVars(f)).filter((v) => v.type === 'list') : [];
  const cols = k.fields;
  const spec = formSpec(FM.draft);
  const steps = spec.steps.length > 0, sheet = spec.display === 'sheet';
  const at = stepOfKeys(spec), mine = at.get(fl.key);
  const lastInStep = spec.fields.filter((x) => at.get(x.key) === mine).pop()?.key === fl.key;
  const setFrom = (from: 'manual' | 'var' | 'api') => set((r) => {
    const l = (r.list ?? {}) as Raw;
    if (l.from === from) return;
    // API 설정은 다른 출처로 가면 숨겨 두었다가 돌아오면 다시 쓴다
    if (l.from === 'api') { stash.source = r.source; delete r.source; }
    if (from === 'api') r.source = stash.source ?? { tool: '', inputs: {}, list: '' };
    l.from = from;
    if (from !== 'var') delete l.var;
    r.list = l;
  });
  const setKeep = (fn: (rows: { field: string; key: string }[]) => void) => setList((l) => { const rows = k.keep.map((x) => ({ ...x })); fn(rows); if (rows.length) l.keep = rows; else delete l.keep; });
  const open = () => openFormListEdit(FM.nodeId, fl.label || fl.key, i, raw.list as Raw, (got) => setFormDraft((d) => { const r = (d.fields as Raw[])[i]; if (r && r.list && typeof r.list === 'object') Object.assign(r.list as Raw, got); }));
  return (
    <div className="fm-tab">
      <div className="seg" role="group" aria-label="목록 데이터">
        {([['manual', '직접 입력'], ['var', '목록 변수'], ['api', 'API 도구']] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={k.from === key} onClick={() => setFrom(key)}>{label}</button>)}
      </div>
      {k.from === 'var' && (
        <label className="f">목록 변수
          <select className="ctl sm" value={k.var} onChange={(e) => setList((l) => { l.var = e.target.value; })}>
            <option value="">(고르세요)</option>
            {listVars.map((v) => <option key={v.key} value={v.key}>{v.label} · {v.key}</option>)}
          </select>
          <span className="help">폼이 열릴 때 그 변수의 목록으로 줄을 만듭니다. 칸은 [목록 설정 열기]에서 도구의 칸으로 채웁니다.</span>
        </label>
      )}
      {k.from === 'api' && fl.source && <SourceTab i={i} fl={fl} raw={raw} fields={fields} set={set} forList />}
      {k.from === 'api' && !fl.source && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => set((r) => { r.source = { tool: '', inputs: {}, list: '' }; })}>API 설정 만들기</button>}
      <div className="lm-inline">
        <button type="button" className="btn sm pri" onClick={open}>목록 설정 열기</button>
        <span className="help">칸 {cols.length}개{k.from === 'manual' ? ` · 줄 ${k.rows.length}개` : ''} · {LAYOUT_LABELS[k.layout]}{k.max ? ` · 최대 ${k.max}개` : ''} — 칸 · 줄 · 항목 HTML · CSS · 코드 값 바꾸기는 목록 노드와 같은 창에서 고칩니다.</span>
      </div>
      <div className="lm-inline">
        <label className="f" style={{ flex: 1 }}>저장값 칸
          <select className="ctl sm" value={k.value} onChange={(e) => setList((l) => { l.value = e.target.value; })}>
            <option value="">(고르세요)</option>
            {cols.map((x) => <option key={x.key} value={x.key}>{x.label} · {x.key}</option>)}
          </select>
        </label>
        <label className="f" style={{ flex: 1 }}>표시값 칸
          <select className="ctl sm" value={k.label} onChange={(e) => setList((l) => { if (e.target.value) l.label = e.target.value; else delete l.label; })}>
            <option value="">저장값 칸과 같음</option>
            {cols.map((x) => <option key={x.key} value={x.key}>{x.label} · {x.key}</option>)}
          </select>
        </label>
      </div>
      <div className="fm-keep" role="group" aria-label="함께 저장할 값">
        <span className="help" style={{ fontWeight: 600 }}>함께 저장할 값(선택) — 고른 줄의 다른 칸도 변수로 저장합니다</span>
        {k.keep.map((x, j) => (
          <div key={j} className="lm-inline">
            <label className="f" style={{ flex: 1 }}>칸
              <select className="ctl sm" value={x.field} onChange={(e) => setKeep((rows) => { rows[j].field = e.target.value; })}>
                <option value="">(고르세요)</option>
                {cols.map((c) => <option key={c.key} value={c.key}>{c.label} · {c.key}</option>)}
              </select>
            </label>
            <label className="f" style={{ flex: 1 }}>저장 이름(변수)<VarPicker value={x.key} onChange={(v) => setKeep((rows) => { rows[j].key = v; })} /></label>
            <button type="button" className="btn xs ghost" style={{ alignSelf: 'end' }} aria-label={`함께 저장할 값 ${j + 1}번째 지우기`} onClick={() => setKeep((rows) => { rows.splice(j, 1); })}>삭제</button>
          </div>
        ))}
        <button type="button" className="btn xs" style={{ justifySelf: 'start' }} disabled={k.keep.length >= FORM_LIMITS.keep} onClick={() => setKeep((rows) => { rows.push({ field: '', key: '' }); })}>+ 추가{k.keep.length >= FORM_LIMITS.keep ? ` (${FORM_LIMITS.keep}개까지)` : ''}</button>
      </div>
      <div className="f">
        <span className="help" style={{ fontWeight: 600 }}>누르면</span>
        <div className="seg" role="group" aria-label="누르면">
          {(['select', 'submit', 'next'] as const).map((t) => {
            const off = t === 'submit' ? sheet : t === 'next' ? !steps : false;
            return <button key={t} type="button" aria-pressed={k.tap === t} disabled={off && k.tap !== t} onClick={() => setList((l) => { l.tap = t; })}>{TAP_LABELS[t]}</button>;
          })}
        </div>
        <span className="help">{k.tap === 'select' ? '줄을 누르면 고르기만 하고, 다시 누르면 바뀝니다.' : k.tap === 'submit' ? '줄을 누르면 바로 폼을 냅니다 — 카드의 [확인] 버튼은 숨깁니다. 카드에서만, 폼에 하나만 둘 수 있습니다.' : `줄을 누르면 그 단계의 [다음]과 같습니다 — 그 단계의 마지막 항목이어야 합니다${lastInStep ? '' : '(지금은 아님)'}.`} {sheet ? '「누르면 이동」은 카드에서만 씁니다.' : ''}{!steps ? ' 「누르면 다음 단계」는 단계가 있는 시트에서만 씁니다.' : ''}</span>
      </div>
      <label className="f">0건일 때 문구(선택)<input className="ctl sm" maxLength={FORM_LIMITS.emptyText} placeholder={EMPTY_TEXT} value={k.emptyText} onChange={(e) => setList((l) => { if (e.target.value) l.emptyText = e.target.value; else delete l.emptyText; })} /></label>
    </div>
  );
}

/** 본인인증 항목 — 버튼 문구, 결과(늘 가린 값)를 넣을 변수 이름. 시험용 흉내라는 것을 알린다 */
function IdvFields({ fl, set }: { fl: FormField; set: (fn: (r: Raw) => void) => void }) {
  const k = fl.idv ?? { button: '', save: { name: '', phone: '', birth: '' } };
  const setIdv = (fn: (v: Raw) => void) => set((r) => { r.idv = r.idv && typeof r.idv === 'object' && !Array.isArray(r.idv) ? r.idv : {}; fn(r.idv as Raw); });
  return (
    <div className="fm-idv">
      <p className="lm-note">시험용 흉내 본인인증입니다 — 고객 화면에 「시험용 본인확인」 띠가 보이고, 새 창에서 가상 사람을 골라 확인합니다. 실제 대행사 창은 아직 붙이지 않았습니다. 늘 필수이며, 한 폼에 하나만 둘 수 있고 휴대폰 인증번호 항목과 함께 둘 수 없습니다.</p>
      <label className="f" style={{ maxWidth: 260 }}>버튼 문구<input className="ctl sm" maxLength={20} value={k.button} onChange={(e) => setIdv((v) => { v.button = e.target.value; })} /></label>
      <div className="fm-check-grid">
        {IDV_SAVES.map(([key, name]) => (
          <label key={key} className="f">{name} 저장 이름(선택)
            <VarPicker value={k.save[key]} onChange={(val) => setIdv((v) => { const save = (v.save && typeof v.save === 'object' ? v.save : {}) as Raw; if (val) save[key] = val; else delete save[key]; v.save = save; })} />
          </label>
        ))}
      </div>
      <p className="help">결과는 늘 가린 값으로 저장합니다(이름 「홍*동」 · 번호 「010-****-5678」 · 생년월일 「1990-**-**」). 비운 이름은 저장하지 않습니다.</p>
    </div>
  );
}

/** 검증 시험 호출 결과 한 줄 — 도구가 낸 결과 이름 · 받은 값 수 · 부르지 못한 까닭 */
function ToolProbeResult({ r }: { r: ToolProbe }) {
  const vars = Object.keys(r.vars ?? {});
  return (
    <div className="fm-probe-out" role="status">
      <b className={r.why ? 'bad' : ''}>결과 「{r.result}」</b>
      {vars.length > 0 && <span className="help">받은 값: {vars.join(' · ')}</span>}
      {r.why && <span className="help">까닭: {r.why}</span>}
    </div>
  );
}

function ProbeResult({ r }: { r: OptionsProbe }) {
  const head = r.state === 'ok' ? `보기 ${r.count}개` : r.state === 'empty' ? '0건' : r.state === 'wait' ? '입력이 비었습니다' : '오류';
  return (
    <div className="fm-probe-out" role="status">
      <b className={r.state === 'error' ? 'bad' : ''}>{head}</b>
      {r.text && <span className="help">고객 문구: {r.text}</span>}
      {r.why && <span className="help">까닭: {r.why}</span>}
      {r.choices.length > 0 && (
        <ol>{r.choices.map((c) => <li key={c.value}><code>{c.value}</code> {c.label}{c.keep && Object.keys(c.keep).length > 0 && <span className="help"> — {Object.entries(c.keep).map(([key, v]) => `{${key}} ${v}`).join(' · ')}</span>}</li>)}</ol>
      )}
      {r.count > r.choices.length && <span className="help">앞 {r.choices.length}개만 보입니다.</span>}
      {r.cut && <span className="help">응답이 {FORM_LIMITS.remoteRows}개를 넘어 앞 {FORM_LIMITS.remoteRows}개만 보기로 씁니다.</span>}
    </div>
  );
}

function LinkTab({ fl, raw, earlier, earlierPicks, set }: { fl: FormField; raw: Raw; earlier: FormField[]; earlierPicks: FormField[]; set: (fn: (r: Raw) => void) => void }) {
  const target = earlier.find((x) => x.key === fl.visible?.target);
  const vis = (raw.visible ?? null) as Raw | null;
  const setVis = (patch: Raw | null) => set((r) => { r.visible = patch === null ? null : { target: '', op: 'eq', value: '', ...((r.visible ?? {}) as Raw), ...patch }; });
  return (
    <div className="fm-tab">
      {CHOICE_TYPES.includes(fl.type) && (
        <label className="f">상위 항목 — 고른 상위값의 보기만 보입니다
          <select className="ctl sm" value={fl.parent} onChange={(e) => set((r) => { if (e.target.value) r.parent = e.target.value; else delete r.parent; FM.choiceText = {}; FM.stash = {}; })}>
            <option value="">없음</option>
            {earlierPicks.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          {fl.parent && <span className="help">{fl.source ? '[선택지] 탭의 API 입력에 상위 항목을 넣어 주세요 — 상위값이 바뀌면 보기를 다시 불러옵니다.' : '[선택지] 탭에서 보기마다 상위값을 적어 주세요(「상위값|표시명」).'}</span>}
        </label>
      )}
      <label className="f">보이는 조건
        <select className="ctl sm" value={fl.visible?.target ?? ''} onChange={(e) => {
          if (!e.target.value) return setVis(null);
          // 여러 개 고르기와 다른 항목은 쓸 수 있는 조건이 다르다 — 대상을 바꾸면 그 종류의 첫 조건으로
          const next = earlier.find((x) => x.key === e.target.value), multi = next?.type === 'checkbox';
          const ops = (multi ? MULTI_VIS_OPS : OPS).map(([k]) => k);
          setVis({ target: e.target.value, ...(ops.includes(fl.visible?.op ?? '') && (fl.visible?.op !== 'in' || PICK_TYPES.includes(next?.type ?? '')) ? {} : { op: ops[0], value: '' }) });
        }}>
          <option value="">늘 보임</option>
          {earlier.map((p) => <option key={p.key} value={p.key}>「{p.label}」이(가)</option>)}
        </select>
      </label>
      {vis && fl.visible && (
        <>
          <div className="seg" role="group" aria-label="조건">
            {(target?.type === 'checkbox' ? MULTI_VIS_OPS : OPS).filter(([k]) => k !== 'in' || (target && PICK_TYPES.includes(target.type))).map(([k, label]) => <button key={k} type="button" aria-pressed={fl.visible!.op === k} onClick={() => setVis({ op: k, ...(k === 'in' ? { values: [] } : {}) })}>{label}</button>)}
          </div>
          {fl.visible.op === 'in' && target && (
            <div className="lm-inline">
              {target.choices.map((ch) => (
                <label key={ch.value} className="chk"><input type="checkbox" checked={(fl.visible!.values ?? []).includes(ch.value)} onChange={(e) => set((r) => { const v = r.visible as Raw; const list = new Set((v.values as string[]) ?? []); if (e.target.checked) list.add(ch.value); else list.delete(ch.value); v.values = [...list]; })} /> {ch.label}</label>
              ))}
            </div>
          )}
          {(fl.visible.op === 'eq' || fl.visible.op === 'ne' || fl.visible.op === 'contains' || fl.visible.op === 'not_contains') && (
            target && CHOICE_TYPES.includes(target.type)
              ? <select className="ctl sm" value={fl.visible.value} onChange={(e) => setVis({ value: e.target.value })}><option value="">(고르세요)</option>{target.choices.map((ch) => <option key={ch.value} value={ch.value}>{ch.label}</option>)}</select>
              : <input className="ctl sm" placeholder="값" value={fl.visible.value} onChange={(e) => setVis({ value: e.target.value })} />
          )}
          <p className="help">조건 항목의 값을 바꿔 이 항목이 숨으면, 적은 값은 저장하지 않습니다(서버가 다시 판정).</p>
        </>
      )}
    </div>
  );
}

/** 저장 이름 고르기 — 「봇 전체 변수」와 「이 흐름 변수」 두 묶음. 목록에 없는 새 이름도 적을 수 있다 */
/**
 * 검증 설정(③ 제출 시 검증 · 단계 검증이 같이 쓴다) — 버튼을 누르면 API 도구로 낸 값을 확인한다(판정은 실행 서비스). 도구를 고르지 않으면 검증하지 않는다.
 * write 는 check 를 가진 쪽(폼 설정 또는 단계 한 줄)을 고친다. inputKeys = 도구에 넘길 수 있는 항목, msgFields = 실패 문구를 보일 수 있는 항목
 */
function CheckFields({ k, raw, write, inputKeys, msgFields }: { k: FormSpec['check']; raw: Raw; write: (fn: (holder: Raw) => void) => void; inputKeys: string[]; msgFields: FormField[] }) {
  const bot = curBot(), f = curFlow();
  const spec = formSpec(FM.draft);
  const found = k ? apiToolOf(k.tool, bot?.tools ?? []) : undefined;
  const setCheck = (fn: (r: Raw) => void) => write((d) => { d.check = d.check && typeof d.check === 'object' && !Array.isArray(d.check) ? d.check : {}; fn(d.check as Raw); });
  const own = bot?.tools ?? [];
  const flowVars = f ? Object.values(allVars(f)).filter((v) => !v.sys && !spec.fields.some((x) => x.key === v.key || derivedVars(x).some((dv) => dv.key === v.key))).map((v) => v.key).sort() : [];
  const map = (Array.isArray(raw.map) ? raw.map : []) as Raw[];
  // [시험 호출] — 출처 설정과 같다. 응답 보기에서 키를 누르면 마지막으로 커서를 둔 경로 칸(통과 · 문구 · 받을 값)에 넣는다
  const [probe, setProbe] = useState<{ busy: boolean; result?: ToolProbe; error?: string }>({ busy: false });
  const [tries, setTries] = useState<Record<string, string>>({});
  const [slot, setSlot] = useState<CheckSlot | null>(null);
  const pick = (path: string) => { if (slot) setCheck((r) => putCheckPath(r, slot, path)); else void navigator.clipboard?.writeText(path); };
  const runProbe = async () => {
    if (!k) return;
    setProbe({ busy: true });
    try {
      const inputs = Object.fromEntries((found?.tool.inputs ?? []).map((x) => [x.label, tries[x.label] ?? '']).filter(([, v]) => v !== ''));
      setProbe({ busy: false, result: await api.previewTool(S.botId, { tool: k.tool, inputs }) });
    } catch (e) { setProbe({ busy: false, error: e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.' }); }
  };
  return (
    <>
      <label className="f">API 도구
        <select className="ctl sm" value={k?.tool ?? ''} onChange={(e) => { setProbe({ busy: false }); setSlot(null); write((d) => {
          if (!e.target.value) { delete d.check; return; }
          d.check = { ...(d.check && typeof d.check === 'object' ? d.check : {}), tool: e.target.value, inputs: {} };
        }); }}>
          <option value="">검증하지 않음</option>
          {own.length > 0 && <optgroup label="등록한 API 도구">{own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
          <optgroup label="예시 API 도구(흉내 응답)">{SAMPLE_TOOLS.filter((t) => !own.some((o) => o.id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
        </select>
      </label>
      {k && !found && <p className="err">도구 「{k.tool}」가 이 봇의 API 도구에 없습니다.</p>}
      {k && found && (
        <>
          <p className="help">{found.sample ? `예시 API 도구 — 바깥으로 나가지 않는 흉내 응답입니다. ${found.tool.desc}` : found.tool.raw ? '이 도구에는 고객이 적은 값이 그대로 전달됩니다(API 도구 화면의 「원본 보내기」).' : '개인정보(마스킹한 항목 · 휴대폰 번호 · 이메일 …)는 가려서 보냅니다. 원본이 필요하면 API 도구 화면에서 「원본 보내기」를 켜세요.'}</p>
          <div className="fm-check-grid">
            {found.tool.inputs.map((i) => (
              <label key={i.label} className="f"><span>{i.label}{i.req && <> <span className="req">필수</span></>}</span>
                <select className="ctl sm" value={k.inputs[i.label] ?? ''} onChange={(e) => setCheck((r) => { const inputs = (r.inputs && typeof r.inputs === 'object' ? r.inputs : {}) as Raw; if (e.target.value) inputs[i.label] = e.target.value; else delete inputs[i.label]; r.inputs = inputs; })}>
                  <option value="">넘기지 않음</option>
                  <optgroup label="이 폼의 항목">{spec.fields.filter((x) => inputKeys.includes(x.key)).flatMap((x) => [x.key, ...derivedVars(x).map((d) => d.key)]).map((key) => <option key={key} value={key}>{key}</option>)}</optgroup>
                  {flowVars.length > 0 && <optgroup label="앞에서 만든 변수">{flowVars.map((key) => <option key={key} value={key}>{key}</option>)}</optgroup>}
                </select>
              </label>
            ))}
          </div>
          <div className="lm-inline">
            <label className="f" style={{ flex: 1 }}>통과 — 응답 경로<input className="ctl sm mono" placeholder="예: result" value={k.pass.path} onFocus={() => setSlot('pass')} onChange={(e) => setCheck((r) => { r.pass = { ...((r.pass ?? {}) as Raw), path: e.target.value.trim() }; })} /></label>
            <label className="f" style={{ flex: 1 }}>이 값이면 통과<input className="ctl sm mono" placeholder="예: OK" value={k.pass.value} onChange={(e) => setCheck((r) => { r.pass = { ...((r.pass ?? {}) as Raw), value: e.target.value }; })} /></label>
          </div>
          <p className="help">경로를 비우면 2xx 응답이면 통과입니다. 2xx 인데 값이 다르거나 4xx 면 업무 실패(폼이 남고 문구를 보임), 5xx · 시간 초과는 「잠시 뒤 다시」입니다.</p>
          <div className="lm-inline">
            <label className="f" style={{ flex: 1 }}>실패 문구 경로(선택)<input className="ctl sm mono" placeholder="예: message" value={k.messagePath} onFocus={() => setSlot('msg')} onChange={(e) => setCheck((r) => { r.messagePath = e.target.value.trim(); })} /></label>
            <label className="f" style={{ flex: 2 }}>응답에 문구가 없을 때<input className="ctl sm" maxLength={FORM_LIMITS.checkText} placeholder={CHECK_DEFAULTS.failText} value={String(raw.failText ?? '')} onChange={(e) => setCheck((r) => { if (e.target.value) r.failText = e.target.value; else delete r.failText; })} /></label>
          </div>
          <p className="help">응답의 문구는 태그를 빼고 {FORM_LIMITS.checkText}자까지 고객에게 보입니다 — 고객에게 보여도 되는 문구를 주는 경로만 적으세요.</p>
          <div className="lm-inline">
            <label className="f">문구를 보일 곳
              <select className="ctl sm" value={k.field} onChange={(e) => setCheck((r) => { if (e.target.value) r.field = e.target.value; else delete r.field; })}>
                <option value="">확인 버튼 위</option>
                {msgFields.map((x) => <option key={x.key} value={x.key}>「{x.label}」 아래</option>)}
              </select>
            </label>
            <label className="f" style={{ maxWidth: 160 }}>업무 실패 횟수<input className="ctl sm" type="number" min={1} max={FORM_LIMITS.checkTries} placeholder={String(CHECK_DEFAULTS.maxTries)} value={raw.maxTries === undefined ? '' : Number(raw.maxTries)} onChange={(e) => setCheck((r) => { if (e.target.value === '') delete r.maxTries; else r.maxTries = Math.trunc(Number(e.target.value)); })} /></label>
          </div>
          <p className="help">정한 횟수만큼 업무 실패하거나, 부른 횟수가 모두 {FORM_LIMITS.checkCalls}번이면 「검증 실패」 출구로 갑니다.</p>
          <div className="f">통과하면 응답 값을 변수로(선택)
            {map.map((m, j) => (
              <div key={j} className="fm-map-row">
                <input className="ctl sm mono" aria-label="응답 경로" placeholder="예: coupon.name" value={String(m.path ?? '')} onFocus={() => setSlot(`map:${j}`)} onChange={(e) => setCheck((r) => { (r.map as Raw[])[j].path = e.target.value.trim(); })} />
                <span aria-hidden>→</span>
                <input className="ctl sm mono" aria-label="변수 이름" placeholder="예: coupon_name" value={String(m.key ?? '')} onChange={(e) => setCheck((r) => { (r.map as Raw[])[j].key = e.target.value.trim(); })} />
                <button type="button" className="btn xs ghost" onClick={() => { setCheck((r) => { (r.map as Raw[]).splice(j, 1); }); setSlot(null); }}>빼기</button>
              </div>
            ))}
            {map.length < FORM_LIMITS.checkMap && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => setCheck((r) => { r.map = [...(Array.isArray(r.map) ? r.map : []), { path: '', key: '' }]; })}>+ 받을 값 추가</button>}
          </div>
          <div className="fm-probe">
            <span className="help" style={{ fontWeight: 600 }}>시험 호출 — 시험 값은 저장하지 않습니다{found.sample ? '' : '. 등록 도구는 저장된 설정으로 부릅니다'}</span>
            {found.tool.inputs.length > 0 && (
              <div className="lm-inline">
                {found.tool.inputs.map((x) => <label key={x.label} className="f" style={{ flex: 1 }}>{x.label}<input className="ctl sm" value={tries[x.label] ?? ''} placeholder="시험 값" onChange={(e) => setTries({ ...tries, [x.label]: e.target.value })} /></label>)}
              </div>
            )}
            <button type="button" className="btn xs" style={{ justifySelf: 'start' }} disabled={probe.busy} onClick={() => void runProbe()}>{probe.busy ? '부르는 중…' : '시험 호출'}</button>
            {probe.error && <p className="err" role="alert">{probe.error}</p>}
            {probe.result && <ToolProbeResult r={probe.result} />}
            {probe.result?.body !== undefined && <BodyTree body={probe.result.body} cut={!!probe.result.bodyCut} status={probe.result.status} slotName={slot ? checkSlotLabel(slot) : null} onPick={pick} />}
          </div>
        </>
      )}
    </>
  );
}

/**
 * 단계(시트 전용, 명세 G) — 단계마다 제목 · 안내 · 이 단계 검증. 어느 항목이 어느 단계인지는 항목 [기본] 탭의 「단계」에서 고른다.
 * 단계를 펼치면 미리보기도 그 단계를 보인다. ↑↓로 단계 차례를 바꾸면 그 단계 항목도 함께 옮겨진다. 단계를 지우면 그 항목은 고르지 않은 상태(마지막 단계에 보임)가 된다
 */
function StepsBlock({ c, spec, at }: { c: Raw; spec: FormSpec; at: Record<string, number> }) {
  const steps = rawSteps(c);
  const setStep = (j: number, fn: (x: Raw) => void) => setFormDraft((d) => fn(d.steps[j]));
  const add = () => setFormDraft((d) => {
    const first = !rawSteps(d).length;
    d.steps = first ? [] : d.steps;
    d.steps.push({ title: '', desc: '', keys: first ? spec.fields.map((x) => x.key) : [] });
    FM.openStep = d.steps.length - 1; FM.openIdx = -1;
  });
  const drop = (j: number) => setFormDraft((d) => { d.steps.splice(j, 1); if (!d.steps.length) delete d.steps; FM.openStep = -1; });
  const moveStep = (j: number, by: number) => setFormDraft((d) => { FM.openStep = shiftStep(d, j, by, FM.openStep); });
  const loose = spec.fields.filter((x) => !steps.some((st) => stepKeys(st).includes(x.key)));
  return (
    <div className="fm-list">
      {!steps.length && <p className="help">항목이 많으면 단계로 나눠 한 화면에 몇 개씩 보일 수 있습니다. 고객은 [다음]으로 넘기고, 단계마다 API 도구로 확인할 수 있습니다.</p>}
      {steps.map((st, j) => {
        const open = FM.openStep === j;
        const keys = stepKeys(st);
        const here = spec.fields.filter((x) => at[x.key] === j);
        const title = String(st.title ?? '');
        const check = st.check && typeof st.check === 'object' && !Array.isArray(st.check) ? (st.check as Raw) : undefined;
        return (
          <div key={j} className={'fm-item' + (open ? ' open' : '')}>
            <div className="fm-head">
              <button type="button" className="fm-toggle" aria-expanded={open} onClick={() => { FM.openStep = open ? -1 : j; FM.openIdx = -1; emit(); }}>
                <span className="fm-no">{j + 1}단계</span><b>{title || '(제목 없음)'}</b>
                <span className="chip">항목 {here.length}개</span>{check && <span className="chip">단계 검증</span>}
              </button>
              <div className="mini-btns">
                <button type="button" aria-label={`${j + 1}단계 위로`} disabled={j === 0} onClick={() => moveStep(j, -1)}>↑</button>
                <button type="button" aria-label={`${j + 1}단계 아래로`} disabled={j === steps.length - 1} onClick={() => moveStep(j, 1)}>↓</button>
                <button type="button" aria-label={`${j + 1}단계 지우기`} onClick={() => drop(j)}>×</button>
              </div>
            </div>
            {open && (
              <div className="fm-body">
                <label className="f">단계 제목<input className="ctl sm" maxLength={FORM_LIMITS.stepTitle} placeholder="예: 기본 정보" value={title} onChange={(e) => setStep(j, (x) => { x.title = e.target.value; })} /></label>
                <label className="f">안내(선택)<input className="ctl sm" maxLength={FORM_LIMITS.stepDesc} value={String(st.desc ?? '')} onChange={(e) => setStep(j, (x) => { x.desc = e.target.value; })} /></label>
                <p className="help">이 단계 항목: {here.length ? here.map((x) => `「${x.label}」`).join(' · ') : '없음'} — 항목의 [기본] 탭 「단계」에서 바꿉니다.{keys.length < here.length ? ' 단계를 고르지 않은 항목은 마지막 단계에 보입니다.' : ''}</p>
                <div className="f">이 단계 검증(선택) <span className="help">— [다음]을 누르면 이 단계 값을 API 도구로 확인합니다. 통과 값을 이 폼의 글자 · 숫자 항목 이름으로 받으면 그 값을 고쳐 넣습니다</span></div>
                <CheckFields k={check ? formSpec({ ...c, check }).check : null} raw={check ?? {}} write={(fn) => setStep(j, fn)}
                  inputKeys={spec.fields.filter((x) => at[x.key] <= j).map((x) => x.key)} msgFields={here} />
              </div>
            )}
          </div>
        );
      })}
      {loose.length > 0 && steps.length > 0 && <p className="help">단계를 고르지 않은 항목 {loose.length}개({loose.map((x) => `「${x.label}」`).join(' · ')})는 마지막 단계에 보입니다. 공개 전에 단계를 골라 주세요.</p>}
      {steps.length < FORM_LIMITS.steps && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={add}>{steps.length ? '+ 단계 추가' : '+ 단계로 나누기'}</button>}
    </div>
  );
}

/** 주소 찾기 도구(명세 E) — 도구 · 검색어를 넣을 도구 입력 · 응답 경로(목록 · 도로명 · 우편번호 · 지번) · 성공 조건 · [시험 호출] */
function AddressSearchTab({ i, raw, set }: { i: number; raw: Raw; set: (fn: (r: Raw) => void) => void }) {
  const stash = (FM.stash[i] ||= {});
  const bot = curBot();
  const own = bot?.tools ?? [];
  const search = raw.search && typeof raw.search === 'object' && !Array.isArray(raw.search) ? (raw.search as Raw) : null;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const k = { tool: str(search?.tool), input: str(search?.input), list: str(search?.list), road: str(search?.road), zip: str(search?.zip), sub: str(search?.sub) };
  const okRaw = search?.ok && typeof search.ok === 'object' ? (search.ok as Raw) : {};
  const ok = { path: str(okRaw.path), value: str(okRaw.value) };
  const found = k.tool ? apiToolOf(k.tool, own) : undefined;
  const setS = (fn: (s: Raw) => void) => set((r) => { r.search = r.search && typeof r.search === 'object' && !Array.isArray(r.search) ? r.search : {}; fn(r.search as Raw); });
  const setOk = (part: 'path' | 'value', v: string) => setS((s) => { const next = { ...ok, [part]: v }; if (next.path || next.value) s.ok = next; else delete s.ok; });
  const [slot, setSlot] = useState<PathSlot | null>(null);
  const [query, setQuery] = useState('');
  const [probe, setProbe] = useState<{ busy: boolean; result?: AddressProbe; error?: string }>({ busy: false });
  const pickPath = (path: string) => { if (slot) setS((s) => putPath(s, slot, path)); else void navigator.clipboard?.writeText(path); };
  const runProbe = async () => {
    setProbe({ busy: true });
    try { setProbe({ busy: false, result: await api.previewAddress(S.botId, { field: raw, query }) }); }
    catch (e) { setProbe({ busy: false, error: e instanceof Error ? e.message : '대화 실행 서비스에 닿지 못했습니다.' }); }
  };
  const path = (label: string, key: 'list' | 'road' | 'zip' | 'sub', placeholder: string) => (
    <label className="f" style={{ flex: 1 }}>{label}<input className="ctl sm mono" placeholder={placeholder} maxLength={FORM_LIMITS.sourcePath} value={k[key]} onFocus={() => setSlot(key)} onChange={(e) => setS((s) => { s[key] = e.target.value.trim(); })} /></label>
  );
  return (
    <div className="fm-tab">
      <div className="seg" role="group" aria-label="주소 입력 방식">
        <button type="button" aria-pressed={!search} onClick={() => search && set((r) => { stash.source = r.search; delete r.search; })}>직접 입력만</button>
        <button type="button" aria-pressed={!!search} onClick={() => !search && set((r) => { r.search = (stash.source as Raw | undefined) ?? { tool: '', input: '', list: '', road: '', zip: '', sub: '' }; })}>주소 찾기 도구</button>
      </div>
      {!search ? <p className="help">고객이 기본주소 · 상세주소 · 우편번호를 직접 적습니다. 주소 찾기 도구를 고르면 [주소 찾기]로 검색해 채웁니다(실제 주소 API 는 키를 넣어 API 도구로 등록한 뒤 고릅니다).</p> : (
        <>
          <label className="f">API 도구
            <select className="ctl sm" value={k.tool} onChange={(e) => { const id = e.target.value; const t = apiToolOf(id, own)?.tool; setProbe({ busy: false }); setS((s) => { s.tool = id; s.input = t?.inputs.find((x) => x.req)?.label ?? t?.inputs[0]?.label ?? ''; }); }}>
              <option value="">(고르세요)</option>
              {own.length > 0 && <optgroup label="등록한 API 도구">{own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
              <optgroup label="예시 API 도구(흉내 응답)">{SAMPLE_TOOLS.filter((t) => !own.some((o) => o.id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
            </select>
          </label>
          {k.tool && !found && <p className="err">도구 「{k.tool}」가 이 봇의 API 도구에 없습니다.</p>}
          {found && (
            <label className="f">검색어를 넣을 도구 입력
              <select className="ctl sm" value={k.input} onChange={(e) => setS((s) => { s.input = e.target.value; })}>
                <option value="">(고르세요)</option>
                {found.tool.inputs.map((x) => <option key={x.label} value={x.label}>{x.label}{x.req ? ' (필수)' : ''}</option>)}
              </select>
            </label>
          )}
          {found && found.tool.inputs.some((x) => x.req && x.label !== k.input) && <p className="err">검색어 말고 필수 입력이 있는 도구는 쓸 수 없습니다(검색어 하나만 보냅니다).</p>}
          <div className="lm-inline">{path('목록 위치(응답 경로)', 'list', '예: results — 비우면 응답 전체')}{path('기본주소 경로', 'road', '예: road')}</div>
          <div className="lm-inline">{path('우편번호 경로', 'zip', '예: zip')}{path('보조 표시(지번) 경로', 'sub', '예: jibun')}</div>
          <div className="lm-inline">
            <label className="f" style={{ flex: 1 }}>성공 조건(선택) — 응답 경로<input className="ctl sm mono" placeholder="예: result.code" maxLength={FORM_LIMITS.sourcePath} value={ok.path} onFocus={() => setSlot('ok')} onChange={(e) => setOk('path', e.target.value.trim())} /></label>
            <label className="f" style={{ flex: 1 }}>값<input className="ctl sm mono" placeholder="예: 0000" maxLength={100} value={ok.value} onChange={(e) => setOk('value', e.target.value)} /></label>
          </div>
          <p className="help">성공 조건을 비우면 2xx 이고 목록이 배열이면 성공입니다. 고객은 두 글자 이상 적어 찾고(폼 하나에서 보기 조회와 합쳐 {FORM_LIMITS.remoteCalls}번까지), 결과는 {FORM_LIMITS.addressRows}개까지 보입니다. 검색어는 대화 기록에 남지 않습니다.</p>
          {found && (
            <div className="fm-probe">
              <span className="help" style={{ fontWeight: 600 }}>시험 호출 — 시험 값은 저장하지 않습니다</span>
              <div className="lm-inline">
                <label className="f" style={{ flex: 1 }}>검색어<input className="ctl sm" value={query} maxLength={FORM_LIMITS.addressQuery} placeholder="예: 판교" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void runProbe(); } }} /></label>
              </div>
              <button type="button" className="btn xs" style={{ justifySelf: 'start' }} disabled={probe.busy || query.trim().length < 2} onClick={() => void runProbe()}>{probe.busy ? '부르는 중…' : '시험 호출'}</button>
              {probe.error && <p className="err" role="alert">{probe.error}</p>}
              {probe.result && (
                <div className="fm-probe-out" role="status">
                  <b className={probe.result.state === 'error' ? 'bad' : ''}>{probe.result.state === 'ok' ? `주소 ${probe.result.count}건` : probe.result.state === 'empty' ? '0건' : probe.result.state === 'wait' ? '검색어가 짧습니다' : '오류'}</b>
                  {probe.result.text && <span className="help">고객 문구: {probe.result.text}</span>}
                  {probe.result.why && <span className="help">까닭: {probe.result.why}</span>}
                  {(probe.result.rows ?? []).length > 0 && <ol>{probe.result.rows!.map((r, j) => <li key={j}>{r.road}{r.sub && <span className="help"> · {r.sub}</span>}{r.zip && <code> {r.zip}</code>}</li>)}</ol>}
                </div>
              )}
              {probe.result?.body !== undefined && <BodyTree body={probe.result.body} cut={!!probe.result.bodyCut} status={probe.result.status} slotName={slot ? slotLabel(slot) : null} onPick={pickPath} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 「응답 보기」 — 받은 응답을 접이식 나무로. 키를 누르면 마지막으로 커서를 둔 경로 칸에 넣고, 칸이 없으면 경로를 복사한다 */
function BodyTree({ body, cut, status, slotName, onPick }: { body: unknown; cut: boolean; status?: number; slotName: string | null; onPick: (path: string) => void }) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const { rows, more } = treeRows(body, closed);
  const toggle = (path: string) => setClosed((c) => { const n = new Set(c); if (n.has(path)) n.delete(path); else n.add(path); return n; });
  return (
    <details className="fm-tree">
      <summary>응답 보기{status ? ` · HTTP ${status}` : ''}</summary>
      <p className="help">{slotName ? `키를 누르면 「${slotName}」 칸에 경로가 들어갑니다.` : '경로 칸에 커서를 두고 키를 누르면 그 칸에 경로가 들어갑니다. 지금은 누르면 경로를 복사합니다.'} 개인정보는 가려서 보입니다.</p>
      <ul aria-label="받은 응답">
        {rows.map((r) => (
          <li key={r.path || '(응답)'} style={{ paddingLeft: r.depth * 14 }}>
            {r.kind !== 'value' && !r.deep ? <button type="button" className="tw" aria-label={`${r.key} ${closed.has(r.path) ? '펼치기' : '접기'}`} aria-expanded={!closed.has(r.path)} onClick={() => toggle(r.path)}>{closed.has(r.path) ? '▸' : '▾'}</button> : <span className="tw" />}
            {r.path ? <button type="button" className="tk" data-path={r.path} title={r.path} onClick={() => onPick(r.path)}>{r.key}</button> : <span className="tk root">{r.key}</span>}
            <span className="tv">{r.text}{r.deep ? ' …' : ''}</span>
          </li>
        ))}
      </ul>
      {more && <p className="help">…더 있음 — {TREE_LIMITS.rows}줄까지 보입니다.</p>}
      {cut && <p className="help">응답이 8KB 를 넘어 앞부분만 보입니다.</p>}
    </details>
  );
}

function VarPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const f = curFlow(), bot = curBot();
  const botVars = [...new Set((bot?.contexts ?? []).map((x) => x.name))].sort();
  const flowVars = f ? Object.values(allVars(f)).filter((v) => !v.sys && !botVars.includes(v.key)).map((v) => v.key).sort() : [];
  const q = value.trim();
  const groups: [string, string[]][] = [['봇 전체 변수', botVars], ['이 흐름 변수', flowVars]].map(([g, list]) => [g as string, (list as string[]).filter((k) => !q || k.includes(q)).slice(0, 12)] as [string, string[]]).filter(([, list]) => list.length);
  return (
    <span className="fm-var">
      <input className="ctl sm mono" value={value} spellCheck={false} onChange={(e) => onChange(e.target.value.trim())} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} aria-autocomplete="list" />
      {open && groups.length > 0 && (
        <span className="fm-var-list" role="listbox">
          {groups.map(([g, list]) => (
            <span key={g} className="grp"><small>{g}</small>{list.map((k) => <button key={k} type="button" role="option" aria-selected={k === value} onMouseDown={(e) => { e.preventDefault(); onChange(k); setOpen(false); }}>{k}</button>)}</span>
          ))}
        </span>
      )}
    </span>
  );
}
