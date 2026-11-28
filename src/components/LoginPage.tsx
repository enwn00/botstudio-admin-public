'use client';

// 관리자 로그인 화면. 계정은 설계 서비스가 뜰 때 환경 값(ADMIN_EMAIL · ADMIN_PASSWORD)으로 만든다 — 화면에서 가입하지 않는다.
import { useState } from 'react';
import { AUTH, login } from '@/lib/auth';
import { Icon } from './icons';

export default function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <main className="login">
      <form className="card login-card" onSubmit={(e) => { e.preventDefault(); void login(email, password, onSignedIn); }}>
        <h1><span className="mk"><Icon name="bot" /></span>봇 스튜디오</h1>
        <p>관리자 페이지에 들어가려면 로그인해 주세요.</p>
        <label className="f">이메일
          <input className="ctl" type="email" name="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="f">비밀번호
          <input className="ctl" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {AUTH.error && <p className="tag-err" role="alert">{AUTH.error}</p>}
        <button className="btn pri" type="submit" disabled={AUTH.busy}>{AUTH.busy ? '확인하는 중…' : '로그인'}</button>
        <p className="help">계정은 서버를 띄울 때 환경 값(<code>ADMIN_EMAIL</code> · <code>ADMIN_PASSWORD</code>)으로 만듭니다. 화면에서 가입하거나 비밀번호를 찾는 기능은 없습니다.</p>
      </form>
    </main>
  );
}
