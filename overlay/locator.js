// 역할·이름·글자로 화면 요소를 찾는 규칙 (Playwright 흉내).
// 스티커를 붙이는 overlay.js 와 자리를 점검하는 scripts/check-specs.js 가 **같은 파일**을 쓴다.
// 둘이 따로 구현하면 점검 결과가 거짓말이 된다.
;(() => {
  if (window.__pkLocator) return

  const INPUT_ROLE = {
    checkbox: 'checkbox',
    radio: 'radio',
    button: 'button',
    submit: 'button',
    reset: 'button',
    range: 'slider',
    search: 'searchbox',
    number: 'spinbutton',
  }

  function implicitRole(el) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'a') return el.hasAttribute('href') ? 'link' : null
    if (tag === 'button') return 'button'
    if (tag === 'select') return el.multiple ? 'listbox' : 'combobox'
    if (tag === 'textarea') return 'textbox'
    if (tag === 'img') return 'img'
    if (tag === 'table') return 'table'
    if (tag === 'nav') return 'navigation'
    if (tag === 'main') return 'main'
    if (tag === 'form') return 'form'
    if (tag === 'ul' || tag === 'ol') return 'list'
    if (tag === 'li') return 'listitem'
    if (/^h[1-6]$/.test(tag)) return 'heading'
    if (tag === 'input') return INPUT_ROLE[(el.type || 'text').toLowerCase()] ?? 'textbox'
    return null
  }

  const roleOf = (el) => el.getAttribute('role') || implicitRole(el)
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()

  function nameOf(el) {
    const label = el.getAttribute('aria-label')
    if (label) return norm(label)

    const by = el.getAttribute('aria-labelledby')
    if (by) {
      const text = by
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
      if (norm(text)) return norm(text)
    }

    if (el.tagName === 'IMG') return norm(el.getAttribute('alt'))
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const labelText = el.labels?.[0]?.textContent
      if (norm(labelText)) return norm(labelText)
      return norm(el.getAttribute('placeholder'))
    }
    return norm(el.textContent)
  }

  function findAll(locator, scope = document) {
    if (!locator) return []
    if (locator.css) {
      try {
        return [...scope.querySelectorAll(locator.css)]
      } catch {
        return []
      }
    }
    // text: 화면에 보이는 글자로 찾는다. 버튼도 표도 아닌 것(제목, 영역 이름)에 쓴다.
    // 같은 글자를 가진 부모가 줄줄이 잡히므로 "가장 안쪽" 것만 남긴다.
    if (locator.text) {
      const want = norm(locator.text).toLowerCase()
      const hits = []
      for (const el of scope.querySelectorAll('*')) {
        if (el.closest('[aria-hidden="true"]')) continue
        const got = norm(el.textContent).toLowerCase()
        if (locator.exact === false ? got.includes(want) : got === want) hits.push(el)
      }
      return hits.filter((el) => !hits.some((other) => other !== el && el.contains(other)))
    }
    const want = norm(locator.name).toLowerCase()
    const out = []
    for (const el of scope.querySelectorAll('*')) {
      // aria-hidden 은 화면 장식용이라 접근성 트리에 없다. 같은 요소가 두 개로 잡히는 주범.
      if (el.closest('[aria-hidden="true"]')) continue
      if (locator.role && roleOf(el) !== locator.role) continue
      if (want) {
        const got = nameOf(el).toLowerCase()
        if (locator.exact === false ? !got.includes(want) : got !== want) continue
      }
      out.push(el)
    }
    return out
  }

  function resolve(element) {
    let scope = document
    if (element.within) {
      const parent = findAll(element.within)[0]
      if (!parent) return []
      scope = parent
    }
    // locator 를 목록으로 적으면 후보를 위에서부터 본다.
    // 딱 1개를 잡는 후보를 먼저 쓰고, 그런 게 없을 때만 여러 개 잡힌 것을 쓴다.
    if (Array.isArray(element.locator)) {
      let fallback = []
      for (const candidate of element.locator) {
        const found = findAll(candidate, scope)
        if (found.length === 1) return found
        if (found.length && !fallback.length) fallback = found
      }
      return fallback
    }
    return findAll(element.locator, scope)
  }

  /** 못 찾았을 때 "그럼 화면엔 뭐가 있나"를 뽑아 고칠 후보를 제안한다. */
  function candidates(locator, limit = 6) {
    const wanted = Array.isArray(locator) ? locator[0] : locator
    if (!wanted) return []
    const want = norm(wanted.name ?? wanted.text ?? '').toLowerCase()

    const rows = []
    for (const el of document.querySelectorAll('*')) {
      if (el.closest('[aria-hidden="true"]')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      const role = roleOf(el)
      const name = wanted.text ? norm(el.textContent) : nameOf(el)
      if (!name || name.length > 60) continue
      // 개발용 도구 패널(TanStack Devtools)은 제품 화면이 아니라서 후보에서 뺀다
      if (/TanStack/i.test(name) || /^\S+\d+ items$/.test(name)) continue
      if (el.closest('[class*="TanStack"],[id*="tanstack"],[data-tanstack]')) continue
      // 역할을 지정했으면 같은 역할만, 아니면 전부
      if (wanted.role && role !== wanted.role) continue
      rows.push({ role, name })
    }

    // 같은 이름 중복 제거 + 원하는 글자와 비슷한 순으로
    const seen = new Set()
    const uniq = rows.filter((r) => {
      const k = `${r.role}|${r.name}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    const score = (s) => {
      const t = s.toLowerCase()
      if (!want) return 0
      if (t === want) return 100
      if (t.includes(want) || want.includes(t)) return 60
      const common = [...new Set(want)].filter((ch) => t.includes(ch)).length
      return (common / Math.max(want.length, 1)) * 40
    }
    return uniq
      .map((r) => ({ ...r, score: score(r.name) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
  }

  // 유틸리티 클래스는 "어느 컴포넌트인지"를 말해주지 않고, 화면이 바뀌면 같이 바뀐다. 프레임워크별로 걸러낸다.
  // 컴포넌트 클래스(card, btn, navbar, form-control …)는 남긴다. 걸러도 경로가 하나로 안 잡히면 describe() 가 태그 경로로 떨어진다.
  const 유틸규칙 = [
    // Tailwind · Windi · UnoCSS (p-4, flex, text-sm, dark:… 등)
    /^(?:-?(?:p|m|px|py|pt|pb|pl|pr|mx|my|mt|mb|ml|mr|w|h|min|max|size|flex|grid|gap|text|font|bg|border|rounded|items|justify|content|inline|block|hidden|shadow|space|divide|leading|tracking|overflow|truncate|line|relative|absolute|fixed|sticky|static|inset|top|left|right|bottom|z|opacity|transition|duration|ease|delay|animate|cursor|select|whitespace|break|order|col|row|self|place|object|aspect|ring|outline|sr|only|is|has|tap|shrink|grow|basis|underline|uppercase|lowercase|capitalize|italic|antialiased|pointer|touch|fill|stroke|filter|blur|backdrop|scale|rotate|translate|origin|transform|visible|invisible|container|dark|group|peer)(?:-|$))/,
    /^-?(?:ms|me|ps|pe|float|clear|columns|decoration|indent|snap|scroll|will|appearance|resize|accent|caret|mix|drop|invert|grayscale|sepia|saturate|contrast|brightness|hue|skew|isolation|hyphens)(?:-|$)/,
    /^box-(?:border|content|decoration)/,
    /^list-(?:none|disc|decimal|inside|outside|image)/,
    /^table-(?:auto|fixed|caption|cell|column|footer-group|header-group|row-group|row)$/,
    /^(?:isolate|contents|flow-root|not-italic|not-sr-only|no-underline|normal-case|line-through|overline|subpixel-antialiased|tabular-nums|ordinal)$/,
    /^(?:from|via|to)-(?:[a-z]+-\d{2,3}|transparent|current|inherit|white|black|\d+%)$/,
    /^-?(?:start|end)-(?:\d|auto|full|px)/,
    // UnoCSS 아이콘 (i-carbon-sun)
    /^i-[a-z\d]+-/,
    // Bootstrap (d-flex, ms-auto, g-3, fw-bold, fs-5, vstack, visually-hidden …)
    /^(?:d|g|gx|gy|fs|fw|fst|lh|align|position|translate|visually|user|offset|mw|mh|vw|vh|display|embed|ratio|row-cols)-/,
    /^link-(?:primary|secondary|success|danger|warning|info|light|dark|body|opacity|offset|underline)/,
    /^(?:vstack|hstack|vr|small|lead|mark|initialism|clearfix|stretched-link|focus-ring|icon-link|no-gutters|h[1-6]|list-unstyled|list-inline(?:-item)?)$/,
    // Bulma (is-*, has-* 는 위에서 걸린다) · Foundation (grid-x, cell, small-6, show-for-…)
    /^(?:column|columns|cell|auto|hide)$/,
    /^(?:small|medium|large|xlarge|xxlarge)-(?:\d|offset|order|up|auto|shrink|cell|centered|uncentered|push|pull|collapse|text)/,
    /^(?:show|hide)-for-/,
    // Tachyons · Basscss 같은 짧은 원자 클래스 (pa3, mt2, f4, dib, tc, ttu …)
    /^[a-z]{1,3}\d{1,3}(?:-[a-z]+)?$/,
    /^(?:dib|db|dn|di|dt|dtc|dit|fl|fr|fn|cf|tc|tl|tr|tj|ttu|ttc|ttl|ttn|ba|bt|bb|bl|br|bn|center|measure|dim|glow|v-mid|v-top|v-btm|v-base|lh-copy|lh-title|lh-solid|b--[a-z-]+)(?:-(?:ns|m|l))?$/,
    // Pure.css 격자
    /^pure-(?:u|g)(?:-|$)/,
    // 색·크기 변형 (btn-primary, alert-danger, btn-sm, form-control-lg). 디자인을 바꾸면 같이 바뀐다
    /-(?:primary|secondary|tertiary|success|danger|warning|info|light|dark|muted|white|black)(?:-|$)/,
    /-(?:xs|sm|md|lg|xl|xxl|2xl)$/,
    // 화면 상태에 따라 붙었다 떨어지는 클래스 (Bootstrap active·show, Angular ng-*, Vue 전환 클래스)
    /^(?:active|show|showing|hiding|fade|in|open|opened|closed|collapsed|collapsing|disabled|selected|checked|focus|focused|hover|loading|loaded|current|expanded|light|was-validated)$/,
    /^ng-/,
    /-(?:enter|leave)(?:-active|-to|-from|-done)?$/,
  ]
  const 유틸클래스 = { test: (c) => 유틸규칙.some((r) => r.test(c)) }

  // CSS-in-JS·번들러가 만든 해시 클래스는 빌드마다 바뀐다.
  //   css-1a2b3c(emotion) · sc-…(styled-components) · Card_root__x9Ya2(CSS Modules) · _root_x9ya2_1(Vite CSS Modules)
  //   jss12 · makeStyles-root-12(JSS) · c-PJLV(Stitches) · kzCsYB(styled-components 해시만 남은 것)
  function 생성된이름(이름) {
    if (이름.length > 40 || /^(?:css|sc|jsx|emotion|svelte|makeStyles)-/.test(이름) || /\d{3,}|__|:r/.test(이름)) return true
    if (/^jss\d+$/.test(이름) || /^_[\w-]*\d/.test(이름) || /^c-[A-Za-z\d]*[A-Z]/.test(이름)) return true
    if (/^[a-z][a-zA-Z]{4,7}$/.test(이름) && (이름.match(/[A-Z]/g) ?? []).length >= 2) return true
    const 꼬리 = 이름.split(/[-_]/).pop() ?? ''
    return 꼬리.length >= 5 && /\d/.test(꼬리) && /[a-z]/i.test(꼬리)
  }

  /** 요소의 클래스 중 오래 가는 것만 (최대 2개) */
  function 안정클래스(el) {
    const out = []
    for (const c of el.classList) {
      if (!c || /[:[\]/.!#%@()]/.test(c) || 유틸클래스.test(c) || 생성된이름(c)) continue
      out.push(c)
      if (out.length === 2) break
    }
    return out
  }

  /**
   * 요소에서 위로 올라가며 짧은 CSS 경로를 만든다 (최대 5단계, id 를 만나면 거기서 멈춤).
   * classes 가 true 면 안정적인 클래스와 data-testid 를 써서 `main > article.post-card > button` 처럼 읽기 쉽게 만든다.
   * false 면 태그와 nth-of-type 만 쓴다.
   */
  function cssPath(el, classes) {
    const parts = []
    for (let cur = el; cur && cur !== document.body && parts.length < 5; cur = cur.parentElement) {
      if (cur.id && !(classes && 생성된이름(cur.id))) {
        parts.unshift(`#${CSS.escape(cur.id)}`)
        break
      }
      const tag = cur.tagName.toLowerCase()
      let sel = tag
      if (classes) {
        const testid = cur.getAttribute('data-testid')
        const cls = 안정클래스(cur)
        if (testid && testid.length <= 60) sel += `[data-testid="${testid.replace(/["\\]/g, '\\$&')}"]`
        else if (cls.length) sel += cls.map((c) => `.${CSS.escape(c)}`).join('')
      }
      const sibs = [...(cur.parentElement?.children ?? [])].filter((x) => x.tagName === cur.tagName)
      if (sibs.length > 1) sel += `:nth-of-type(${sibs.indexOf(cur) + 1})`
      parts.unshift(sel)
    }
    return parts.join(' > ')
  }

  /**
   * 아무 요소나 찍었을 때, 나중에 다시 찾아갈 수 있는 지정 방식을 만든다.
   * 역할+글자로 잡히면 그걸 쓰고(사람이 읽을 수 있음), 안 되면 CSS 경로로 떨어진다.
   */
  function describe(el) {
    const role = roleOf(el)
    const name = nameOf(el)
    if (role && name && name.length <= 60) {
      const cand = { role, name }
      if (findAll(cand).length === 1) return cand
    }
    if (name && name.length <= 60) {
      const cand = { text: name }
      if (findAll(cand).length === 1) return cand
    }
    // 마지막 수단: 부모를 거슬러 올라가며 짧은 CSS 경로를 만든다.
    // 안정적인 클래스를 쓴 경로가 이 요소 하나만 잡을 때만 쓰고, 아니면 예전처럼 태그 경로로 떨어진다.
    const 경로 = cssPath(el, true)
    try {
      const 잡힘 = document.querySelectorAll(경로)
      if (잡힘.length === 1 && 잡힘[0] === el) return { css: 경로 }
    } catch {}
    return { css: cssPath(el, false) }
  }

  /** 찍은 자리를 사람이 알아볼 이름으로 (카드 제목용) */
  function labelFor(el) {
    const name = nameOf(el)
    if (name) return name.length > 30 ? name.slice(0, 30) + '…' : name
    return el.tagName.toLowerCase()
  }

  /**
   * 드래그로 잡은 범위를 다시 찾아갈 수 있게 저장한다.
   * 화면 좌표 그대로 두면 창 크기만 바뀌어도 엉뚱한 데를 가리킨다.
   * 그래서 "그 범위를 품고 있는 요소" 를 기준으로 삼고, 그 안에서의 비율로 적어둔다.
   */
  function describeRegion(rect) {
    let anchor = document.body
    let best = Infinity
    for (const el of document.querySelectorAll('*')) {
      if (el.closest('#__planning_kit_overlay__')) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      const 품는다 =
        r.left <= rect.left + 1 && r.top <= rect.top + 1 &&
        r.right >= rect.right - 1 && r.bottom >= rect.bottom - 1
      if (!품는다) continue
      const 넓이 = r.width * r.height
      if (넓이 < best) {
        best = 넓이
        anchor = el
      }
    }
    const a = anchor.getBoundingClientRect()
    return {
      el: describe(anchor),
      box: {
        x: (rect.left - a.left) / a.width,
        y: (rect.top - a.top) / a.height,
        w: rect.width / a.width,
        h: rect.height / a.height,
      },
    }
  }

  /** 저장해둔 위치(요소든 범위든)를 지금 화면의 사각형으로 바꾼다. 못 찾으면 null. */
  function rectOf(at) {
    if (!at) return null
    if (at.box && at.el) {
      const anchor = findAll(at.el)[0]
      if (!anchor) return null
      const a = anchor.getBoundingClientRect()
      // DOMRect 로 돌려준다. right·bottom 이 없으면 그걸 쓰는 쪽(코멘트 캡처·말풍선 자리)이 NaN 이 된다
      return new DOMRect(a.left + at.box.x * a.width, a.top + at.box.y * a.height, at.box.w * a.width, at.box.h * a.height)
    }
    const el = findAll(at)[0]
    return el ? el.getBoundingClientRect() : null
  }

  window.__pkLocator = {
    findAll, resolve, roleOf, nameOf, norm, candidates, describe, labelFor, describeRegion, rectOf,
    // 점검(scripts/check-locator.js)용. 요소에서 CSS 경로에 쓸 클래스만 고른다
    stableClasses: 안정클래스,
  }
})()
