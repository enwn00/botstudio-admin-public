// 테스트에서 화면 코드를 그대로 불러오기 위한 연결.
// 화면 코드는 번들러 방식으로 쓴다 — 확장자 없이 부르고('./store'), '@/…' 는 src 를 가리킨다. Node 는 그 둘을 모르므로 여기서 풀어 준다.
//   node --import ./test/register.mjs --test "test/**/*.test.ts"
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const src = path.resolve(import.meta.dirname, '..', 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = null;
    if (specifier.startsWith('@/')) target = path.join(src, specifier.slice(2));
    else if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith('file:') && !path.extname(specifier)) target = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    if (target) {
      for (const ext of ['.ts', '.tsx']) {
        if (existsSync(target + ext)) return nextResolve(pathToFileURL(target + ext).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
