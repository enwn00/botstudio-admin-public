'use client';

import { useEffect } from 'react';
import { S, emit } from '@/lib/store';

export default function Toast() {
  const t = S.toast;
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => { if (S.toast?.key === t.key) { S.toast = null; emit(); } }, 2800);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return <div className="toast" role="status">{t.text}</div>;
}
