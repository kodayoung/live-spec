// 요소 지정 방식(describe)의 CSS 경로 점검.  실행: npm run check:locator
//   Tailwind·해시 클래스는 건너뛰고 오래 가는 클래스만 쓰는지, 그 경로가 정확히 그 요소 하나를 다시 찾는지 본다.
//   Chrome 이 없다면 npx playwright install chromium 을 한 번 실행하세요.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const 브라우저 = await chromium.launch()
const 쪽 = await 브라우저.newPage()
await 쪽.setContent(`<body>
  <main id="app">
    <section class="flex gap-4 p-4 css-1a2b3c">
      <article class="post-card rounded-lg shadow-md Card_root__x9Ya2">
        <div class="flex"><span class="text-sm"></span><span class="text-sm"></span></div>
        <div data-testid="card-actions" class="flex"><i></i><i></i></div>
      </article>
      <article class="post-card"><div class="flex"><span class="text-sm"></span></div></article>
    </section>
    <div class="flex"><div class="flex"><div class="flex"><div class="flex"><div class="flex"><b class="plain"></b></div></div></div></div></div>
  </main>
  <div id=":r1:"><p class="flex a"></p><p class="flex b"></p></div>
</body>`)
await 쪽.addScriptTag({ content: fs.readFileSync('overlay/locator.js', 'utf8') })

// [찍을 요소를 고르는 식, 기대하는 CSS 경로(null 이면 "그 요소 하나를 다시 찾는지"만 본다)]
const 경우 = [
  ['#app', '#app'],
  ['main section article:nth-of-type(1) div:nth-of-type(1) span:nth-of-type(2)',
    '#app > section > article.post-card:nth-of-type(1) > div:nth-of-type(1) > span:nth-of-type(2)'],
  ['article:nth-of-type(1) [data-testid=card-actions] i:nth-of-type(2)',
    '#app > section > article.post-card:nth-of-type(1) > div[data-testid="card-actions"]:nth-of-type(2) > i:nth-of-type(2)'],
  // 5단계까지만 올라간다
  ['b.plain', null],
  // 생성된 id(:r1:)는 믿지 않고 위로 더 올라간다
  ['p.b', null],
]
for (const [고름, 기대] of 경우) {
  const { css, 다시찾음, 같은요소 } = await 쪽.evaluate((sel) => {
    const el = document.querySelector(sel)
    const css = window.__pkLocator.describe(el).css
    const 잡힘 = css ? window.__pkLocator.findAll({ css }) : []
    return { css, 다시찾음: 잡힘.length, 같은요소: 잡힘[0] === el }
  }, 고름)
  if (기대 !== null) assert.equal(css, 기대, `${고름} → ${css}`)
  assert.ok(css, `${고름}: css 지정이 아니라 role/text 로 잡혔습니다 (테스트 요소를 바꾸세요)`)
  assert.equal(다시찾음, 1, `${고름}: ${css} 가 ${다시찾음}개 잡힘`)
  assert.ok(같은요소, `${고름}: ${css} 가 다른 요소를 가리킴`)
  assert.ok(!/(?:flex|gap-|p-4|text-sm|rounded|shadow|css-|__)/.test(css), `${고름}: 유틸·해시 클래스가 섞임 ${css}`)
  console.log(`통과  ${css}`)
}
await 브라우저.close()
