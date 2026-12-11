// 요소 지정 방식(describe)의 CSS 경로 점검.  실행: npm run check:locator
//   Tailwind·Bootstrap·Bulma·Foundation·Tachyons 같은 유틸리티 클래스와 해시 클래스는 건너뛰고 오래 가는 클래스만 쓰는지, 그 경로가 정확히 그 요소 하나를 다시 찾는지 본다.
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
  <div id="bs">
    <div class="card shadow-sm mb-3 d-flex"><div class="card-body d-flex align-items-center gap-2 p-3"><span class="badge text-bg-primary ms-auto"></span></div></div>
    <div class="card product-card border-0 rounded-3 col-md-6 active"><div class="card-body"><span class="price fw-bold fs-5"></span></div></div>
  </div>
  <div id="bulma"><div class="columns is-mobile"><div class="column is-half has-text-centered"><div class="box notice-box"><i class="is-size-4"></i></div></div></div></div>
  <div id="fd"><div class="grid-x grid-padding-x"><div class="cell small-6 medium-4"><div class="callout"><i class="show-for-medium"></i></div></div></div></div>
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
  // Bootstrap: 유틸리티(d-flex, ms-auto, fw-bold …)와 색·크기 변형, 상태(active)는 빼고 컴포넌트 클래스를 쓴다
  ['#bs .badge', '#bs > div.card:nth-of-type(1) > div.card-body > span.badge'],
  ['#bs .price', '#bs > div.card.product-card:nth-of-type(2) > div.card-body > span.price'],
  // Bulma: is-*, has-*, columns/column 은 빼고 box 를 쓴다
  ['#bulma i', '#bulma > div > div > div.box.notice-box > i'],
  // Foundation: grid-x, cell, small-6 은 빼고 callout 을 쓴다
  ['#fd i', '#fd > div > div > div.callout > i'],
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

// 클래스 하나씩: 걸러야 할 것과 남겨야 할 것
const 걸러야함 = [
  // Tailwind · UnoCSS
  'flex', 'p-4', 'text-sm', 'ms-2', 'from-blue-500', 'i-carbon-sun', 'columns-2',
  // Bootstrap
  'd-flex', 'd-md-none', 'ms-auto', 'me-2', 'pe-none', 'g-3', 'gx-2', 'fw-bold', 'fs-5', 'lh-sm', 'col-md-6', 'row', 'row-cols-2',
  'align-items-center', 'justify-content-between', 'position-relative', 'start-0', 'translate-middle', 'visually-hidden', 'vstack',
  'w-100', 'mw-100', 'vh-100', 'float-end', 'link-primary', 'btn-primary', 'btn-sm', 'text-bg-dark', 'active', 'show', 'collapsed',
  // Bulma · Foundation
  'is-flex', 'is-active', 'has-text-centered', 'column', 'columns', 'cell', 'grid-x', 'small-6', 'medium-offset-2', 'show-for-small-only', 'hide-for-large',
  // Tachyons · Pure
  'pa3', 'mt2', 'f4', 'fw6', 'dib', 'tc', 'ttu', 'w-50-ns', 'pure-u-1-2', 'pure-g',
  // 해시 · 생성된 이름
  'css-1a2b3c', 'sc-bdVaJa', 'Card_root__x9Ya2', '_root_x9ya2_1', 'jss12', 'makeStyles-root-12', 'c-PJLV', 'kzCsYB', 'svelte-1x2y3z',
  // 상태 · 전환
  'ng-star-inserted', 'ng-touched', 'fade-enter-active', 'v-leave-to',
]
const 남겨야함 = ['card', 'card-body', 'btn', 'navbar', 'nav-link', 'form-control', 'list-group-item', 'table', 'post-card', 'product-card', 'notice-box', 'callout', 'box', 'modal-dialog', 'BlogPost', 'MuiButton-root']
const 결과 = await 쪽.evaluate(([a, b]) => {
  const 고름 = (c) => {
    const el = document.createElement('div')
    el.className = c
    return window.__pkLocator.stableClasses(el).length > 0
  }
  return { 샌것: a.filter(고름), 빠진것: b.filter((c) => !고름(c)) }
}, [걸러야함, 남겨야함])
assert.deepEqual(결과.샌것, [], `걸러야 할 클래스가 남았습니다: ${결과.샌것.join(' ')}`)
assert.deepEqual(결과.빠진것, [], `남겨야 할 클래스가 걸렸습니다: ${결과.빠진것.join(' ')}`)
console.log(`통과  클래스 거르기 ${걸러야함.length}개 · 남기기 ${남겨야함.length}개`)
await 브라우저.close()
