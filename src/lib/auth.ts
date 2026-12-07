// 관리자 로그인 상태. 로그인은 설계 서비스의 세션 쿠키로 하고, 여기는 「지금 누구인지」만 들고 있는다.
// 막는 것은 서버다 — 로그인하지 않으면 관리자 API 가 401 을 돌려준다. 화면은 그때 로그인 화면으로 돌아간다.
import { api, setUnauthorizedHandler, type AdminUser } from './api';
import { S, emit } from './store';

export const AUTH = {
  /** 서버에 물어봤는가 — 묻기 전에는 로그인 화면도 본 화면도 그리지 않는다 */
  checked: false,
  user: null as AdminUser | null,
  /** 쓰던 중에 로그인이 풀렸는가 — 다시 로그인하면 들고 있던 것(고치던 시나리오 · 초안)을 그대로 두고 그 자리로 간다 */
  expired: false,
  /** 로그인이 필요한 곳인가. 읽기 전용 데모는 로그인 없이 둘러본다 */
  required: true,
  busy: false,
  error: '',
};

/** 본 화면을 보여 줘도 되는가 */
export const signedIn = () => AUTH.checked && (!AUTH.required || AUTH.user !== null);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 쓰던 중에 로그인이 풀리면(401) 들고 있던 것을 내려놓고 로그인 화면으로 간다
setUnauthorizedHandler(() => {
  if (!AUTH.user && !AUTH.checked) return;
  AUTH.user = null; AUTH.checked = true; AUTH.expired = true; AUTH.error = AUTH.error || '로그인이 풀렸습니다. 고치던 내용은 그대로 있으니 다시 로그인해 주세요.';
  emit();
});

/** 화면이 처음 뜰 때 — 이미 로그인해 있는지 서버에 묻는다. 로그인해 있으면(또는 필요 없으면) then 을 부른다 */
export async function checkAuth(then: () => void) {
  try {
    const me = await api.me();
    AUTH.user = me.user; AUTH.required = me.loginRequired; AUTH.error = '';
  } catch (e) {
    AUTH.user = null; AUTH.required = true; AUTH.error = `서버에 닿지 못했습니다: ${message(e)}`;
  }
  AUTH.checked = true;
  emit();
  if (signedIn()) then();
}

export async function login(email: string, password: string, then: () => void) {
  if (AUTH.busy) return;
  AUTH.busy = true; AUTH.error = ''; emit();
  try {
    AUTH.user = (await api.login(email, password)).user;
    S.loading = true;
  } catch (e) {
    AUTH.error = message(e);
  }
  AUTH.busy = false;
  emit();
  if (AUTH.user) then();
}

export async function logout() {
  try { await api.logout(); } catch { /* 서버에 닿지 못해도 화면은 로그인으로 돌린다 */ }
  AUTH.user = null; AUTH.error = ''; AUTH.expired = false;
  emit();
}
