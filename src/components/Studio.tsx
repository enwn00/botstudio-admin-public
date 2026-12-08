'use client';

import { useEffect, useRef } from 'react';
import { currentPath, go, guardLeave, loadBots, openPath, settingsDirty, untrainedCount } from '@/lib/actions';
import { hasUnsavedDraft } from '@/lib/knowledge';
import { noteServedBy } from '@/lib/backend';
import { AUTH, checkAuth, logout, signedIn } from '@/lib/auth';
import { chatUrl } from '@/lib/links';
import { errCount } from '@/lib/rules';
import { S, curBot, emit, useStudio, type Route } from '@/lib/store';
import BackendSwitch from './BackendSwitch';
import Editor from './editor/Editor';
import { Icon } from './icons';
import LoginPage from './LoginPage';
import Modals from './Modals';
import VersionModal from './VersionModal';
import { Page } from './pages';
import RefsTab from './RefsTab';
import Toast from './Toast';
import { CommandPalette } from './CommandPalette';
import { BotTestWindow } from './BotTest';
import AiKeyModal, { AiKeyButton } from './AiKeyModal';
import AiBuilderPanel, { AiBuilderButton } from './AiBuilderPanel';
import { AB } from '@/lib/aiBuilder';

/** 본문으로 — 제목(h1)이 있으면 제목, 없으면(편집기) 본문 영역에 포커스 */
function focusMain() {
  const main = document.getElementById('main');
  const h1 = main?.querySelector<HTMLElement>('h1');
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } else main?.focus({ preventScroll: true });
}

/** 왼쪽 메뉴 — [묶음 이름, [화면, 이름, 아이콘][]] */
const NAV: [string, [Route, string, string][]][] = [
  ['', [['home', '홈', 'home']]],
  ['만들기', [['flows', '시나리오', 'flow'], ['flowmap', '흐름 지도', 'swap'], ['knowledge', '지식(문서)', 'doc'], ['parts', 'API 도구', 'plug']]],
  ['언어 이해', [['intents', '인텐트', 'intent'], ['entities', '엔터티', 'tag'], ['contexts', '변수', 'variable']]],
  ['운영', [['release', '테스트 · 배포', 'rocket'], ['stats', '통계', 'stats'], ['logs', '대화 기록', 'log']]],
  ['챗봇 화면', [['skin', '스킨 · 인트로', 'palette']]],
];
const THEME_KEY = 'botstudio-admin-theme';

/** 밝게 ↔ 어둡게. 고른 적이 없으면 기기 설정을 따른다(globals.css 의 prefers-color-scheme). */
function toggleTheme() {
  const root = document.documentElement;
  const now = root.dataset.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = now === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* 저장을 못 해도 이번 화면에서는 바뀐다 */ }
}

export default function Studio() {
  useStudio();
  // 읽기 전용 데모(설계 서비스의 DEMO_READ_ONLY)면 위에 안내를 띄운다. 막는 것은 서버가 하고, 여기는 알리기만 한다.
  // 「처음 데이터로 되돌리기」는 쓸 수 있는 곳(로컬 개발 환경)에서만 단추를 보인다
  const readOnly = S.readOnly;
  useEffect(() => {
    fetch('/api/v1/health', { cache: 'no-store' })
      .then((res) => { noteServedBy(res); return res.json(); })
      .then((json: { data?: { readOnly?: boolean; resettable?: boolean } }) => { S.readOnly = !!json.data?.readOnly; S.resettable = !!json.data?.resettable; emit(); })
      .catch(() => { /* 상태를 못 읽어도 화면은 그대로 쓴다 */ });
  }, []);
  useEffect(() => {
    try { const saved = localStorage.getItem(THEME_KEY); if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved; } catch { /* 기기 설정을 따른다 */ }
    // 로그인해 있는지부터 묻는다 — 로그인해 있을 때(또는 읽기 전용 데모처럼 필요 없을 때)만 봇을 불러온다
    void checkAuth(() => void loadBots());
  }, []);

  const ready = !S.loading && !S.loadError, bot = ready ? curBot() : undefined;
  // 저장하지 않은 변경(시나리오 · 스킨)이 있으면 새로 고침 · 탭 닫기 전에 브라우저가 한 번 묻게 한다. 화면 안 이동은 확인 창이 따로 막는다
  const unsaved = ready && (S.bots.some((b) => b.flows.some((f) => f.dirty)) || settingsDirty() || hasUnsavedDraft());
  // 주소 ↔ 화면 — 처음 열 때 주소대로 열고, 그 뒤로는 화면이 바뀔 때마다 주소를 쌓는다(뒤로 가기 · 새로 고침 · 링크 공유)
  const placed = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (!placed.current) { placed.current = true; openPath(window.location.pathname, true, window.location.search); return; }
    const want = currentPath();
    if (want !== window.location.pathname + window.location.search) window.history.pushState(null, '', want);
  });
  useEffect(() => {
    const pop = () => { if (placed.current) openPath(window.location.pathname, false, window.location.search); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved]);
  // 메뉴(왼쪽 메뉴 · 머리줄)로 화면을 바꾸면 포커스를 새 화면 제목으로 — 키보드로 메뉴를 다시 지나지 않게
  const lastRoute = useRef(S.route);
  useEffect(() => {
    if (lastRoute.current === S.route) return;
    lastRoute.current = S.route;
    if (document.activeElement?.closest('.lnb, .gnb')) focusMain();
  });
  // 봇 목록에서는 전에 고른 봇이 남아 있어도 봇 전용 메뉴 · 단추를 숨김
  const refs = S.route === 'refs', inBot = !!bot && S.route !== 'bots' && !refs;
  const noLnb = S.route === 'editor' || !inBot;

  if (!AUTH.checked) return <div className="shell"><div className="loading">불러오는 중…</div><BackendSwitch /></div>;
  if (!signedIn()) return <><LoginPage onSignedIn={() => { const keep = AUTH.expired && S.bots.length > 0; AUTH.expired = false; if (keep) { S.loading = false; emit(); } else void loadBots(); }} /><BackendSwitch /></>;

  return (
    <div className={'shell' + (inBot && AB.open ? ' ab-on' : '')}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); focusMain(); }}>본문으로 건너뛰기</a>
      <header className="gnb">
        <button type="button" className="logo" onClick={() => go('bots')} title="봇 목록으로"><span className="mk"><Icon name="bot" /></span><span>봇 스튜디오</span></button>
        <span className="sp" />
        {readOnly && <span className="chip warn ro" role="status" title="둘러보기와 테스트 대화는 됩니다. 저장 · 공개 · 삭제는 서버가 받지 않습니다"><Icon name="info" size={14} />읽기 전용 데모<span className="more"> · 저장 · 공개는 되지 않습니다</span></span>}
        <div className="gnb-tools">
          {inBot && bot && <a className="btn sm" href={chatUrl(bot.id)} target="_blank" rel="noreferrer" title="공개된 버전으로 대화하는 고객 화면을 새 창으로 엽니다"><Icon name="external" size={16} /><span className="txt">챗봇 페이지 열기</span></a>}
          {inBot && <button type="button" className="btn sm pri" onClick={() => go('release')} title="테스트 · 배포 화면으로 갑니다 — 시나리오별 공개는 거기서 합니다"><Icon name="rocket" size={16} /><span className="txt">테스트 · 배포</span></button>}
          <button type="button" className="iconbtn" onClick={() => go('refs')} aria-current={S.route === 'refs' ? 'page' : undefined} aria-label="만든 기준 · 동작 규칙" title="만든 기준 · 동작 규칙(봇과 상관없는 설명 자료)"><Icon name="help" /></button>
          {inBot && <AiBuilderButton />}
          <AiKeyButton />
          <button type="button" className="iconbtn" onClick={toggleTheme} aria-label="밝게 · 어둡게 바꾸기" title="밝게 · 어둡게 바꾸기"><Icon name="sun" /></button>
          {AUTH.user && <span className="who" title={AUTH.user.email}>{AUTH.user.name}</span>}
          {AUTH.user && <button type="button" className="btn sm ghost" onClick={() => guardLeave(() => void logout())}>로그아웃</button>}
        </div>
      </header>

      <div className={'frame' + (noLnb ? ' nolnb' : '')}>
        {bot ? <Lnb /> : <aside className="lnb" />}
        <main className="amain" id="main" tabIndex={-1}>
          {refs ? <RefsTab />
            : S.loading ? <div className="loading">불러오는 중…</div>
              : S.loadError ? <div className="loading err"><p>서버에서 봇을 불러오지 못했습니다: {S.loadError}</p><button className="btn" onClick={() => { S.loading = true; void loadBots(); }}>다시 시도</button></div>
                : S.route === 'editor' ? <Editor /> : <Page />}
        </main>
      </div>
      <Modals />
      <VersionModal />
      <AiKeyModal />
      <Toast />
      <CommandPalette menus={NAV} hasBot={inBot} />
      {inBot && <AiBuilderPanel />}
      {inBot && <BotTestWindow />}
      <BackendSwitch />
    </div>
  );
}

function Lnb() {
  const bot = curBot();
  // 좁은 화면(768px 이하)에서는 왼쪽 메뉴가 가로 띠가 된다 — 지금 메뉴가 띠 밖에 있으면 보이게 민다
  const route = S.route;
  useEffect(() => { document.querySelector<HTMLElement>('.lnb [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [route]);
  const problems = bot.flows.filter((f) => !f.archived).reduce((a, f) => a + errCount(f, bot), 0), pending = untrainedCount(bot.intents);
  const badge = (k: Route) => {
    if (k === 'flows' && problems > 0) return <span className="chip err cnt" title="공개하기 전에 고쳐야 하는 오류">{problems}</span>;
    if (k === 'skin' && settingsDirty()) return <span className="chip warn cnt">저장 안 됨</span>;
    if (k === 'intents' && pending > 0) return <span className="chip warn cnt" title="학습 전 예시 — [학습]을 눌러야 반영됩니다">학습 전 {pending}</span>;
    return null;
  };
  return (
    <aside className="lnb" aria-label="관리자 메뉴">
      <button type="button" className="botsw" onClick={() => go('bots')} title="다른 봇으로 바꾸거나 새 봇을 만듭니다">
        <span className="av"><Icon name="bot" /></span>
        <span><small>지금 봇</small><b>{bot.name}</b></span>
        <span className="go"><Icon name="swap" size={16} /></span>
      </button>
      {NAV.map(([group, items]) => (
        <div key={group || 'top'} style={{ display: 'contents' }}>
          {group && <div className="lgrp">{group}</div>}
          {items.map(([k, label, icon]) => (
            <button key={k} type="button" className="litm" aria-current={S.route === k ? 'page' : undefined} onClick={() => go(k)}>
              <Icon name={icon} /><span>{label}</span>{badge(k)}
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}
