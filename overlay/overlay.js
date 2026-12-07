// 화면 옆에 서는 화면정의서 패널. 프론트 코드는 건드리지 않고 프록시가 끼워 넣는다.
// 패널은 프론트 스타일과 서로 영향이 없도록 Shadow DOM 안에서 산다.
// 패널이 열리면 앱 본문을 패널 폭만큼 좁힌다 - 화면 위에 뜨는 것은 마우스 점선과 선택 테두리뿐이다.
;(() => {
  if (window.__specOverlayLoaded) return
  window.__specOverlayLoaded = true

  const BASE = '/__spec'
  const POLL_MS = 1000
  // 폭은 고정. 끌어서 조절하는 건 좁다는 말이 나오면 그때
  const PANEL_W = 460
  // 공유 링크(정적 묶음)에서는 서버가 없다. 미리 구워둔 파일에서 읽는다.
  const 혼자서 = Boolean(window.__PK_STANDALONE)
  // 화면정의서 YAML 을 고치면 프론트 개발 서버가 화면을 통째로 새로 고친다(tailwind 가 docs 폴더까지 훑어서). 패널이 글을 알아서
  // 다시 읽으니 그 새로 고침만 흘려보낸다. 개발 서버 웹소켓(Vite HMR)이 만들어지기 전에 끼워야 해서 맨 위에 둔다
  if (!혼자서 && window.WebSocket) {
    const 원래 = window.WebSocket
    window.WebSocket = class extends 원래 {
      constructor(url, protocols) {
        super(url, protocols)
        this.__pkHmr = [].concat(protocols ?? []).includes('vite-hmr') // 앱이 쓰는 다른 웹소켓은 건드리지 않는다
      }
      addEventListener(type, fn, ...rest) {
        if (!this.__pkHmr || type !== 'message' || typeof fn !== 'function') return super.addEventListener(type, fn, ...rest)
        return super.addEventListener(type, (e) => (typeof e.data === 'string' && e.data.includes('"full-reload"') && e.data.includes('화면정의서') ? undefined : fn.call(this, e)), ...rest)
      }
    }
  }
  const 정적 = (name) => `/__spec/${name}?v=${window.__PK_BUILD ?? ''}` // ?v= 는 공유 링크 캐시 피하기(scripts/bundle.js 구운때)
  // 지금 보는 게 기획 건 가지인가(develop 은 아니다). 그 건이 손대지 않은 화면에서는 번호를 찍지 않고 손댄 화면 목록만 알린다
  const 건가지 = () => (window.__PK_PLAN?.slug && window.__PK_PLAN.slug !== 'develop' ? window.__PK_PLAN : null)
  // 이 항목 전용 스펙인가. 갈래 폴더 스펙(_건)은 읽어 온 항목으로 가린다 - 합본과 원래 갈래에 같은 파일이 있다.
  // 프로젝트 폴더 스펙은 plans: 로, 합본(covers:)이면 덮는 건 것도 넣는다
  const 이건이름 = () => [window.__PK_PLAN?.slug, ...(window.__PK_PLAN?.covers ?? [])]
  const 이건스펙 = (s) => Boolean(s.plans) && (s._건 ? s._건 === window.__PK_PLAN?.slug : s.plans.some((p) => 이건이름().includes(p)))
  // 제품마다 다른 값(.env 의 ISSUE_LINKS · MENU_ROUTES). 프록시와 공유 링크가 window.__PK_CONF 로 넘긴다
  const 설정 = window.__PK_CONF ?? {}
  // 코멘트가 올라가는 곳의 이름. 공유 링크는 깃랩뿐이라 설정이 없으면 깃랩이다
  const 호스트 = 설정.host || '깃랩'
  /** 'a=b, c = d' 꼴 설정을 [[a, b], [c, d]] 로. 값 없는 조각은 버리고 같은 이름(대소문자 무시)은 처음 것만 */
  const 짝들 = (s) => {
    const 본것 = new Set()
    const 결과 = []
    for (const 조각 of String(s ?? '').split(',')) {
      const [k, v] = 조각.split(/=(.*)/s).map((x) => (x ?? '').trim())
      if (!k || !v || 본것.has(k.toLowerCase())) continue
      본것.add(k.toLowerCase())
      결과.push([k, v])
    }
    return 결과
  }
  // 브라우저 저장칸. 사생활 보호 창·쿠키 차단이면 꺼내는 것부터 오류라 저장칸 이름으로 받는다
  const 읽기 = (s, k) => {
    try {
      return window[s].getItem(k)
    } catch {
      return null
    }
  }
  const 쓰기 = (s, k, v) => {
    try {
      window[s].setItem(k, v)
    } catch {
      /* 사생활 보호 창 */
    }
  }

  let specs = []
  let specsRaw = ''
  let open = false
  let 선택 = null // 선택된 항목의 element.id
  // 패널 [고치기]로 화면정의서를 고치는 곳({ file, at }). 그동안 패널을 다시 그리지 않는다. 쓰던 글이 날아가지 않게
  let 고치는중 = null
  let 초안 = null // 기획안에 없는 자리를 찍거나 범위를 잡아 아직 등록 전인 코멘트 항목
  let threadsBySpec = new Map() // 요소id → 스레드 목록
  let commentsOff = null // 깃랩이 꺼져 있을 때 안내 문구
  let 로그인필요 = false // 공유 링크에서 아직 깃랩 로그인을 안 한 상태
  const 메뉴목록주소 = {} // 메뉴 → 깃랩에서 그 메뉴의 화면 코멘트만 필터링해 보는 주소
  let adhoc = [] // 스펙에 없는 자리에 달린 코멘트
  let adhocKeys = '' // 위 목록이 바뀌었는지 보는 값
  let targets = [] // { el, count, element, spec }
  let lastRoute = location.pathname
  let 브랜치 = null
  let 코멘트모드 = false // 화면 요소를 찍거나 범위를 끌어 코멘트를 다는 중. 켜져 있는 동안은 화면이 또렷이 다르게 보여야 한다
  let 담음 = [] // 작성 창의 [담기]로 쌓아 둔 코멘트 { t, route, 글, 캡처, 캡처할까, 이름, 오류 }. 화면을 옮겨도 남고 오른쪽 아래에서 한 번에 올린다
  // 패널 탭: spec(화면정의서) | guide(데모 확인 순서) | cmt(이 화면 코멘트)
  let 탭 = ['guide', 'cmt'].includes(읽기('sessionStorage', 'pk.tab')) ? 읽기('sessionStorage', 'pk.tab') : 'spec'

  /* ---------------- 요소 찾기 ---------------- */
  // 규칙은 overlay/locator.js 한 곳에만 있다. 점검 스크립트도 같은 파일을 쓴다.
  const { resolve } = window.__pkLocator

  /* ---------------- 앱 본문 밀어내기 ---------------- */
  // 프론트 뿌리는 w-screen(100vw) 으로 화면을 꽉 채운다. 패널이 열리면 그 폭만 다시 정한다.
  // 토스트·다이얼로그 배경처럼 화면에 고정된 것들도 패널 폭만큼 왼쪽으로 비킨다.
  // Tailwind 유틸 클래스 이름에 기댄다. 프론트가 클래스를 바꾸면 여기만 고친다.
  const push = document.createElement('style')
  push.id = '__planning_kit_push__'
  push.textContent = `
    html.__pk-spec-open body { width: calc(100vw - ${PANEL_W}px) !important; }
    html.__pk-spec-open .w-screen { width: calc(100vw - ${PANEL_W}px) !important; min-width: 0 !important; }
    html.__pk-spec-open .fixed.right-0, html.__pk-spec-open .fixed.inset-0 { right: ${PANEL_W}px !important; }
    /* 오른쪽에서 여는 서랍(vaul)은 right-1.5 라 위 규칙에 안 걸려 패널 밑으로 깔렸다. 클래스 대신 방향 속성으로 잡는다 */
    html.__pk-spec-open [data-vaul-drawer][data-vaul-drawer-direction="right"] { right: ${PANEL_W + 6}px !important; max-width: calc(100vw - ${PANEL_W + 12}px) !important; }
    /* 코멘트 모드: 커서부터 달라 보이게 */
    html.__pk-comment, html.__pk-comment * { cursor: crosshair !important; }
  `
  document.head.appendChild(push)

  // 아이콘은 한 벌(16 격자 · 1.5 선)로 그린다. 이모지·기호 글자를 아이콘 대신 쓰지 않는다
  const 아이콘길 = {
    말풍선: '<path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.5L4.5 14v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z"/>',
    그림: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="m2.5 10.5 3-3 3 3 1.5-1.5 3 3"/><circle cx="10.5" cy="6.5" r=".75"/>',
    바깥: '<path d="M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/>',
    이동: '<path d="M3 8h10M9 4l4 4-4 4"/>',
    범위: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" stroke-dasharray="2.5 2"/>',
  }
  const 아이콘 = (이름, 크기 = 14) =>
    `<svg class="ic" width="${크기}" height="${크기}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${아이콘길[이름]}</svg>`

  /* ---------------- Shadow DOM ---------------- */

  const host = document.createElement('div')
  host.id = '__planning_kit_overlay__'
  const root = host.attachShadow({ mode: 'open' })
  document.documentElement.appendChild(host)
  // 앱이 상세 패널·창을 열면 그 밖의 휠·터치 스크롤을 문서에서 막는다(react-remove-scroll). 기획 도구 패널 스크롤이
  // 거기 걸려 멈추지 않게 이 안에서 난 스크롤 이벤트는 문서로 올려 보내지 않는다
  for (const 종류 of ['wheel', 'touchmove']) host.addEventListener(종류, (e) => e.stopPropagation(), { passive: true })

  root.innerHTML = `
    <style>
      :host { all: initial; }
      /* 패널 자체 색. 붙이는 화면의 색 변수는 빌려 쓰지 않는다 */
      #panel, #fabs, #cbar, #composer, #tray, #toast, #hover, #mark, #sel, #pins, #kit {
        --g50: #f8fafc; --g100: #eef2f6; --g200: #e3e8ef; --g500: #697586; --g700: #364152; --g900: #121926;
        --b50: #e7f9e8; --b500: #0cc560; --b700: #119d5c;
        --err: #f34321; --blue: #3182f6;
        font: 13px/1.6 'Pretendard Variable', -apple-system, 'Segoe UI', sans-serif;
        color: var(--g900); box-sizing: border-box;
      }
      #panel *, #fabs *, #composer *, #tray *, #kit * { box-sizing: border-box; }
      /* 키보드로 옮겨 다닐 때 지금 자리가 보이게. all: unset 으로 그린 버튼도 같은 테두리 */
      #panel :focus-visible, #fabs :focus-visible, #composer :focus-visible, #tray :focus-visible, #kit :focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; border-radius: 4px; }
      #panel ::selection, #composer ::selection { background: color-mix(in srgb, var(--b500) 28%, transparent); }
      .ic { flex: none; vertical-align: -0.18em; }
      a .ic { margin-left: 2px; }
      /* 오른쪽 아래 버튼 둘: 코멘트 달기 · 화면정의서 */
      #fabs { position: fixed; right: 24px; bottom: 24px; z-index: 2147483600; display: flex; gap: 8px; pointer-events: auto; }
      #fabs.open { right: ${PANEL_W + 24}px; }
      #fabs button { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 16px; border: 0; border-radius: 999px; cursor: pointer; font: inherit; font-weight: 600; font-size: 13px;
        background: var(--g700); color: #fff; box-shadow: 0 4px 12px rgba(16,24,40,.18); }
      #fab .n { opacity: .7; font-weight: 500; margin-left: 4px; }
      /* 기획 건이 손대지 않은 화면. 흐리게 둬 볼 게 없다는 걸 멀리서도 알게 */
      #fab.off { background: #fff; color: var(--g500); font-weight: 500; box-shadow: 0 4px 12px rgba(16,24,40,.12), inset 0 0 0 1px var(--g200); }
      #cfab { background: #fff; color: var(--g700); box-shadow: 0 4px 12px rgba(16,24,40,.18), inset 0 0 0 1px var(--g200); }
      #cfab.on { background: var(--blue); color: #fff; box-shadow: 0 4px 12px rgba(49,130,246,.4); }
      /* 코멘트 모드 띠. 켜져 있는 동안 화면 위 가운데에 떠서 지금 무엇을 하는 중인지 알린다 */
      #cbar { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483600; display: none; pointer-events: none;
        padding: 8px 14px; border-radius: 999px; background: var(--blue); color: #fff; font-size: 12px; font-weight: 600;
        box-shadow: 0 4px 12px rgba(16,24,40,.25); white-space: nowrap; }
      #cbar.on { display: block; }
      #cbar.push { left: calc((100vw - ${PANEL_W}px) / 2); }
      /* 코멘트 작성 창. 찍은 자리 옆에 뜬다 */
      #composer { position: fixed; z-index: 2147483601; display: none; width: 320px; padding: 10px 12px; border-radius: 10px; pointer-events: auto;
        background: #fff; border: 1px solid var(--g200); box-shadow: 0 8px 24px rgba(16,24,40,.25); }
      #composer.on { display: block; }
      #composer .cmt { margin: 0; padding: 0; border: 0; }
      #composer .hd { font-size: 11px; font-weight: 700; color: var(--blue); margin-bottom: 6px; }
      /* 이 자리에 이미 달린 코멘트. 같은 궁금증이면 새 이슈 대신 답글로 가게 먼저 보여 준다 */
      #composer .had { font-size: 11px; font-weight: 600; color: var(--g700); margin: 0 0 6px; }
      /* 이 자리에 달린 코멘트는 한 줄씩. 많아도 목록만 스크롤하고 입력칸·[등록]은 늘 보인다. 줄을 누르면 그 코멘트에 답글로 */
      #composer .list { max-height: min(36vh, 220px); overflow: auto; margin: 0 -6px 4px; scrollbar-width: thin; scrollbar-color: var(--g200) transparent; }
      #composer .row { all: unset; box-sizing: border-box; display: flex; align-items: baseline; gap: 6px; width: 100%; padding: 5px 6px; border-radius: 6px; cursor: pointer; font-size: 12px; }
      #composer .row:hover { background: var(--g50); }
      #composer .row.on { background: var(--b50); }
      #composer .row .who { flex: none; font-size: 11px; font-weight: 600; color: var(--g700); }
      #composer .row .txt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #composer .row.on .txt { white-space: pre-wrap; }
      #composer .row .tags { flex: none; }
      #composer .list details > summary { padding: 5px 6px; cursor: pointer; font-size: 11px; font-weight: 600; color: var(--g500); }
      #composer .mode { font-size: 11px; color: var(--b700); margin: 8px 0 4px; }
      #composer .mode:empty { display: none; }
      #composer .opt { display: flex; gap: 6px; align-items: center; margin-top: 6px; font-size: 11px; color: var(--g700); cursor: pointer; white-space: nowrap; }
      #composer .opt input { margin: 0; }
      /* 담아 둔 코멘트. 작성 창의 [담기]로 쌓아 두고 오른쪽 아래 버튼 위에서 한 번에 올린다 */
      #tray { position: fixed; right: 24px; bottom: 72px; z-index: 2147483600; display: none; width: 300px; padding: 10px 12px; border-radius: 10px; pointer-events: auto;
        background: #fff; border: 1px solid var(--g200); box-shadow: 0 8px 24px rgba(16,24,40,.25); }
      #tray.on { display: block; }
      #tray.push { right: ${PANEL_W + 24}px; }
      #tray .cmt { margin: 0; padding: 0; border: 0; }
      #tray .hd { font-size: 11px; font-weight: 700; color: var(--g700); margin-bottom: 4px; }
      #tray ol { list-style: none; margin: 0 -6px; padding: 0; max-height: min(40vh, 260px); overflow: auto; scrollbar-width: thin; scrollbar-color: var(--g200) transparent; }
      #tray li { display: flex; gap: 8px; align-items: flex-start; padding: 5px 6px; border-radius: 6px; }
      #tray li:hover { background: var(--g50); }
      #tray .what { flex: 1; min-width: 0; }
      #tray .name { font-size: 11px; font-weight: 600; color: var(--g500); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #tray .txt { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #tray .cmt button.del { padding: 2px 6px; }
      #tray .q { flex: none; margin-top: 1px; }
      /* 왼쪽 아래 작은 버튼: 기획 도구 개선 요청. 기획안과 상관없는 일이라 앱 화면을 가리지 않게 작고 흐리게 둔다 */
      #kit { position: fixed; left: 12px; bottom: 12px; z-index: 2147483600; pointer-events: auto; }
      #kitBtn { all: unset; cursor: pointer; display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px; font-size: 11px; font-weight: 600;
        background: #fff; color: var(--g500); box-shadow: 0 2px 6px rgba(16,24,40,.12), inset 0 0 0 1px var(--g200); }
      #kitBtn:hover, #kit.on #kitBtn { color: var(--g700); }
      #kitBox { display: none; position: absolute; left: 0; bottom: 32px; width: 300px; padding: 10px 12px; border-radius: 10px;
        background: #fff; border: 1px solid var(--g200); box-shadow: 0 8px 24px rgba(16,24,40,.25); }
      #kit.on #kitBox { display: block; }
      #kitBox .cmt { margin: 0; padding: 0; border: 0; }
      #kitBox .hd { font-size: 11px; font-weight: 700; color: var(--g700); margin-bottom: 6px; }
      #kitBox textarea { min-height: 80px; }
      /* 잠깐 떴다 사라지는 알림 (캡처를 못 붙인 채 올렸을 때 등) */
      #toast { position: fixed; bottom: 72px; left: 50%; transform: translateX(-50%); z-index: 2147483602; display: none; pointer-events: none;
        padding: 8px 14px; border-radius: 8px; background: var(--g900); color: #fff; font-size: 12px; box-shadow: 0 4px 12px rgba(16,24,40,.25); }
      #toast.on { display: block; }
      /* 패널 바탕은 .head·.tools·.body 가 칠한다 */
      #panel { position: fixed; top: 0; right: 0; bottom: 0; width: ${PANEL_W}px; z-index: 2147483600;
        display: none; flex-direction: column; border-left: 1px solid var(--g200); pointer-events: none; }
      #panel.open { display: flex; }
      #panel > .head, #panel > .tools, #panel > .body { background: #fff; pointer-events: auto; }
      .head { flex: none; padding: 14px 20px 8px; }
      .tabs { display: flex; gap: 14px; }
      .tab { all: unset; cursor: pointer; font-size: 12px; font-weight: 700; color: var(--g500); padding: 2px 0 3px; }
      .tab:hover { color: var(--g700); }
      .tab.on { color: var(--b700); box-shadow: inset 0 -2px 0 var(--b500); }
      .tab[hidden] { display: none; }
      .head h2 { margin: 4px 0 0; font-size: 15px; font-weight: 700; }
      .path { margin: 2px 0 0; font-size: 11px; color: var(--g500); }
      .tools { flex: none; display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 20px 12px; align-items: center; }
      .tools:empty { display: none; }
      .tools select { font: inherit; font-size: 11px; max-width: 100%; border: 1px solid var(--g200); border-radius: 6px;
        padding: 3px 6px; background: var(--g50); color: var(--g700); }
      .tools select.mock { border-color: var(--b500); }
      .tools #plan { font-weight: 600; }
      #patch, #publish { all: unset; cursor: pointer; font-size: 11px; font-weight: 600; padding: 3px 8px; border: 1px solid var(--g200); border-radius: 6px; background: #fff; color: var(--g700); }
      #patch:hover, #publish:hover { border-color: var(--b500); color: var(--b700); }
      #publish.sure { border-color: var(--b500); background: var(--b500); color: #fff; }
      #publish:disabled { opacity: .6; cursor: default; }
      .body { flex: 1; overflow: auto; padding: 8px 12px 40px; scrollbar-width: thin; scrollbar-color: var(--g200) transparent; }
      .credit { flex: none; margin: 0; padding: 5px 20px; border-top: 1px solid var(--g200); background: #fff; pointer-events: auto; font-size: 10px; color: var(--g500); text-align: right; }
      /* 접고 펴는 줄은 모두 같은 꺾쇠. 펴면 아래로 돈다 */
      #panel summary, #composer summary { list-style: none; }
      #panel summary::-webkit-details-marker, #composer summary::-webkit-details-marker { display: none; }
      #panel summary::before, #composer summary::before { content: ''; display: inline-block; flex: none; width: 5px; height: 5px; margin: 0 8px 2px 1px; vertical-align: middle;
        border: solid var(--g500); border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); transition: transform .15s ease-out; }
      #panel details[open] > summary::before, #composer details[open] > summary::before { transform: rotate(45deg); }
      /* 패널 코멘트: 답글과 해결된 것, 넷째 미해결부터는 접어 둔다 */
      .thread details.replies > summary { margin: 2px 0; cursor: pointer; font-size: 11px; color: var(--g500); }
      .cmt details.more { margin: 0 0 8px; }
      .cmt details.more > summary { padding: 2px 0 6px; cursor: pointer; font-size: 11px; font-weight: 600; color: var(--g500); }
      .group { margin: 14px 10px 4px; font-size: 11px; font-weight: 700; color: var(--g500); }
      .empty { margin: 20px 10px; color: var(--g500); }
      .item { padding: 10px; border-radius: 8px; cursor: pointer; }
      .item:hover { background: var(--g50); }
      .item.on { background: var(--b50); cursor: default; }
      .item .h { display: flex; align-items: center; gap: 6px; font-weight: 700; }
      .num { flex: none; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--b500); color: #fff;
        font-size: 11px; font-weight: 700; line-height: 20px; text-align: center; }
      .num.nokb { background: var(--g500); }
      .num.own { background: #fff; color: var(--b700); box-shadow: inset 0 0 0 1.5px var(--b500); }
      .num.adhoc { background: var(--blue); }
      /* 기획 건 항목의 추가·변경·그대로 배지. 이미 만든 화면 위에 얹는 기획이라 무엇을 더하고 고칠지 먼저 보이게 */
      .chg { flex: none; font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 4px; background: var(--g100); color: var(--g700); }
      .chg.add { background: var(--b50); color: var(--b700); }
      .chg.mod { background: #fff4e0; color: #b45309; }
      .item .name { flex: 1; min-width: 0; }
      .badge { flex: none; font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 8px; background: #f59e0b; color: #111; }
      .tag { flex: none; font-size: 11px; font-weight: 600; color: var(--g500); }
      .tag.lost { color: var(--err); }
      .desc { margin: 6px 0 0 26px; color: var(--g700); }
      .desc p { margin: 0 0 4px; }
      .desc p.sub { margin: 10px 0 2px; font-weight: 600; color: var(--g900); }
      .desc p.sub:first-child { margin-top: 0; }
      .desc p.kv b { font-weight: 600; color: var(--g900); margin-right: 6px; }
      .desc ul { margin: 0 0 4px; padding-left: 16px; }
      .desc li { margin: 0 0 2px; }
      .desc p.now, .desc p.now b { color: var(--g500); }
      .desc p.dev { color: #b45309; }
      .desc details.why { margin: 8px 0 4px; }
      .desc details.why summary { cursor: pointer; font-size: 11px; color: var(--g500); }
      .none { margin: 0; color: var(--g500); font-style: italic; }
      .desc a, .ov a, .cmt a, .guide a { color: var(--b700); text-decoration: none; }
      .desc a:hover, .ov a:hover, .cmt a:hover, .guide a:hover { text-decoration: underline; }
      /* 확인 순서 탭: 화면별 묶음 → 단계 체크리스트 */
      .guide { margin: 6px 10px 10px; }
      .guide .gtitle { display: flex; align-items: baseline; gap: 8px; font-weight: 700; font-size: 13px; }
      .guide .gtitle .cnt { margin-left: auto; font-size: 11px; font-weight: 600; color: var(--g500); }
      .guide .gtitle .gpick { min-width: 0; max-width: 70%; height: 26px; padding: 0 6px; font: inherit; border: 1px solid var(--g200); border-radius: 6px; background: #fff; }
      .guide .gtitle .greset { font: inherit; font-size: 11px; font-weight: 600; color: var(--b700); background: none; border: 0; padding: 0; cursor: pointer; }
      .guide .gtitle .greset:hover { text-decoration: underline; }
      .guide .bar { height: 4px; margin: 6px 0 10px; border-radius: 2px; background: var(--g100); overflow: hidden; }
      .guide .bar i { display: block; height: 100%; background: var(--b500); }
      .guide details { margin: 0 0 8px; border: 1px solid var(--g200); border-radius: 8px; }
      .guide summary { display: flex; align-items: center; gap: 8px; padding: 8px 10px; cursor: pointer; list-style: none; font-weight: 700; font-size: 12px; }
      .guide summary::-webkit-details-marker { display: none; }
      .guide summary::before { margin: 0 0 0 2px; }
      .guide summary .cnt { margin-left: auto; font-size: 11px; font-weight: 600; color: var(--g500); }
      .guide summary .cnt.all { color: var(--b700); }
      .guide summary a { font-size: 11px; font-weight: 600; }
      .guide .steps { margin: 0; padding: 0 10px 6px; list-style: none; }
      .guide .step { display: grid; grid-template-columns: 16px 22px 1fr; gap: 0 6px; padding: 8px 0; border-top: 1px solid var(--g100); }
      .guide .step input { margin: 2px 0 0; accent-color: var(--b500); cursor: pointer; }
      .guide .step .sn { height: 18px; border-radius: 9px; background: var(--g100); color: var(--g700); font-size: 10px; font-weight: 700; line-height: 18px; text-align: center; }
      .guide .step .do { font-weight: 600; color: var(--g900); }
      .guide .step ul { grid-column: 3; margin: 4px 0 0; padding-left: 14px; color: var(--g700); }
      .guide .step li { margin: 0 0 2px; }
      .guide .step.done .do, .guide .step.done ul { color: var(--g500); text-decoration: line-through; text-decoration-color: var(--g200); }
      .guide .note { margin: 0 0 10px; padding: 8px 10px; border-radius: 8px; background: var(--g50); color: var(--g700); font-size: 12px; }
      .guide .note b { display: block; margin-bottom: 2px; font-size: 11px; color: var(--g500); }
      .guide .note ul { margin: 0; padding-left: 16px; }
      .guide code, details.rev code { font-size: 11px; padding: 0 3px; border-radius: 3px; background: var(--g100); }
      /* 코멘트 탭: 검색칸 · 이 화면 코멘트 수 · 항목 이름 단추가 붙은 코멘트 카드 */
      .clist { margin: 6px 10px 10px; }
      .csearch { width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--g200); border-radius: 8px; font: inherit; font-size: 12px;
        background: var(--g50); color: var(--g900); }
      .csearch:focus { background: #fff; border-color: var(--blue); outline: none; }
      .cmeta { margin: 8px 0 10px; font-size: 11px; color: var(--g500); }
      .citem { margin: 0 0 10px; }
      .citem .cmt { margin: 0; padding: 0; border: 0; }
      .cgo { all: unset; display: inline-flex; align-items: center; gap: 6px; max-width: 100%; margin: 0 0 4px; cursor: pointer;
        font-size: 12px; font-weight: 600; color: var(--g700); }
      .cgo:hover { color: var(--b700); }
      .cgo .num { min-width: 18px; height: 18px; line-height: 18px; }
      /* 기획 건 개정 이력·기준. 화면정의서 탭 맨 위에 접어 둔다 */
      details.rev { margin: 4px 10px 6px; font-size: 11px; color: var(--g500); }
      details.rev > summary { padding: 4px 0; cursor: pointer; font-weight: 600; }
      details.rev table { width: 100%; margin: 4px 0 6px; border-collapse: collapse; font-size: 12px; color: var(--g700); }
      details.rev td { padding: 5px 0; border-top: 1px solid var(--g100); vertical-align: top; }
      details.rev td:first-child { width: 88px; padding-right: 8px; color: var(--g500); font-variant-numeric: tabular-nums; white-space: nowrap; }
      details.rev .desc { margin: 4px 0 6px; font-size: 12px; font-weight: 400; }
      /* 기획 건 화면에서 develop 기획안은 접어 둔다 */
      details.base { margin: 14px 0 0; }
      details.base > summary { margin: 0 10px; padding: 6px 0; cursor: pointer; font-size: 11px; font-weight: 700; color: var(--g500); border-top: 1px solid var(--g200); }
      /* 기획 건이 손대지 않은 화면에서 보이는, 그 건이 손댄 화면 목록 */
      .touched { margin: 12px 10px; }
      .touched p { margin: 0 0 8px; color: var(--g500); }
      .touched ul { margin: 0; padding-left: 16px; }
      .touched li { margin: 2px 0; }
      .touched li small { display: block; font-size: 11px; color: var(--g500); }
      .touched a { color: var(--b700); text-decoration: none; }
      .touched a:hover { text-decoration: underline; }
      /* 이 화면 밖(서랍·창)에서 바뀌는 곳 */
      .elsewhere { margin: 6px 10px 10px; padding: 8px 10px; border-radius: 8px; background: #fff7e6; font-size: 12px; color: #92400e; }
      .elsewhere b { font-weight: 700; }
      .elsewhere ul { margin: 4px 0 0; padding-left: 16px; }
      .ov { margin: 6px 10px 10px; padding: 10px 12px; border-radius: 8px; background: var(--g50); }
      .ovp + .ovp { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--g200); }
      .ovh { font-weight: 700; font-size: 12px; }
      .ov .desc { margin: 4px 0 0; }
      .ov .ovm { margin: 4px 0 0; font-size: 11px; color: var(--g500); }
      /* 기획 건 머리: 피그마 설명칸의 맨 위 '페이지 설명' 자리 */
      .plan { margin: 6px 10px 10px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--g200); }
      .plan .desc { margin: 4px 0 0; }
      /* 번호 색은 화면 핀과 같다: 추가 초록 · 변경 주황 · 그대로 회색 */
      .num.own.mod, #pins .pin.mod { color: #b45309; box-shadow: inset 0 0 0 1.5px #f59e0b; }
      .num.own.keep, #pins .pin.keep { color: var(--g500); box-shadow: inset 0 0 0 1.5px var(--g500); }
      .more { margin: 10px 0 0 26px; }
      /* 패널 [고치기]. 내 컴퓨터에서 띄운 도구에서만 보인다. 고치는 동안 그 칸의 원래 글은 감추고 글상자를 보인다 */
      .fix { all: unset; cursor: pointer; font-size: 11px; font-weight: 600; color: var(--b700); }
      .fix:hover { text-decoration: underline; }
      .fixrow { margin: 0 0 8px; }
      .plan .ovh .fix, .guide .note b .fix { float: right; }
      .guide .step .fix { margin-left: 6px; opacity: 0; }
      .guide .step:hover .fix, .guide .step .fix:focus-visible { opacity: 1; }
      .fixing > :not(.fixform):not(.h):not(.sn) { display: none !important; }
      .guide .step.fixing .sn { grid-column: 2; }
      .fixform { display: grid; gap: 8px; margin: 8px 0 0; grid-column: 3; }
      .fixform label { display: grid; gap: 3px; font-size: 11px; font-weight: 600; color: var(--g500); }
      .fixform :is(input, select, textarea) { font: inherit; font-size: 12px; font-weight: 400; line-height: 18px; color: var(--g900); padding: 5px 8px;
        border: 1px solid var(--g200); border-radius: 6px; background: #fff; resize: vertical; }
      .fixform :is(input, select, textarea):focus { border-color: var(--blue); outline: none; }
      .fixform .fixerr { margin: 0; color: #d92d20; font-size: 11px; }
      .fixform .fixerr:empty { display: none; }
      .fixbtns { display: flex; justify-content: flex-end; gap: 6px; }
      .fixbtns button { font: inherit; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 6px; border: 1px solid var(--g200); background: #fff; color: var(--g700); cursor: pointer; }
      .fixbtns button[type="submit"] { border-color: var(--b500); background: var(--b500); color: #fff; }
      .fixbtns button:disabled { opacity: .5; cursor: default; }
      .hist h5, .cmt h5 { margin: 0 0 6px; font-size: 11px; font-weight: 700; color: var(--g500); }
      .hist { padding-top: 8px; border-top: 1px solid var(--g200); }
      .hist button { all: unset; cursor: pointer; font-size: 11px; color: var(--b700); }
      .hist .rev { margin: 0 0 8px; }
      .hist .when { font-size: 11px; color: var(--g500); }
      .hist .msg { font-size: 11px; }
      .hist .line { white-space: pre-wrap; font-size: 11px; padding: 1px 4px; border-radius: 3px; }
      .hist .del { background: #fef2f2; color: #991b1b; text-decoration: line-through; }
      .hist .add { background: #f0fdf4; color: #166534; }
      .hist .same { color: var(--g500); }
      .cmt { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--g200); position: relative; }
      .thread { margin: 0 0 8px; padding: 8px 9px; border: 1px solid var(--g200); border-radius: 6px; background: #fff; }
      .thread.done { background: #f0fdf4; border-color: #bbf7d0; }
      .note { margin: 0 0 6px; }
      .note:last-child { margin-bottom: 0; }
      .note .who { font-size: 11px; color: var(--g500); }
      .note .txt { white-space: pre-wrap; }
      .cmt textarea { width: 100%; min-height: 56px; resize: vertical; border: 1px solid var(--g200); border-radius: 6px;
        padding: 6px 8px; font: inherit; background: #fff; color: inherit; }
      .acts { display: flex; gap: 6px; margin-top: 6px; align-items: center; flex-wrap: wrap; }
      .cmt button { all: unset; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; padding: 4px 10px; border-radius: 6px; background: var(--b500); color: #fff;
        font-size: 11px; font-weight: 600; }
      .cmt button.ghost { background: var(--g100); color: var(--g700); }
      .cmt button:disabled { opacity: .5; cursor: default; }
      .hint, .tags { font-size: 11px; color: var(--g500); }
      .err { font-size: 11px; color: var(--err); }
      .err:empty { display: none; }
      .mention { position: absolute; z-index: 10; background: #fff; border: 1px solid var(--g200); border-radius: 6px;
        box-shadow: 0 6px 18px rgba(0,0,0,.18); max-height: 150px; overflow: auto; }
      .mention div { padding: 5px 9px; cursor: pointer; font-size: 12px; }
      .mention div:hover, .mention div.on { background: var(--b50); }
      /* 화면 위에 남는 것: 마우스 점선 · 선택 테두리 · 드래그 범위. 전부 클릭을 받지 않는다 */
      #hover, #mark, #sel { position: fixed; display: none; pointer-events: none; z-index: 2147483599; border-radius: 3px; }
      #hover { border: 1px dashed var(--b500); }
      #mark { box-sizing: border-box; border-radius: 6px; border: 2px solid var(--b500); outline: 2px solid rgba(255,255,255,.8); }
      #mark.region { border-style: dashed; background: rgba(49,130,246,.08); }
      #sel { border: 2px dashed var(--blue); background: rgba(49,130,246,.12); }
      /* 패널을 열지 않아도 보이는 것: 기획 건 항목의 테두리(spot)와 번호 핀(pin), 미해결 코멘트 말풍선(cm).
         테두리는 요소에서 4px 떨어져 두르고 클릭을 받지 않는다. 핀·말풍선은 요소 바깥 모서리에 붙어 요소를 가리지 않는다.
         핀·말풍선을 누르면 패널의 그 항목으로 간다 */
      #pins .spot { position: fixed; display: none; pointer-events: none; z-index: 2147483598; box-sizing: border-box; border-radius: 6px; border: 1.5px dashed var(--b500); }
      #pins .spot.mod { border-color: #f59e0b; }
      #pins .spot.keep { border-color: var(--g500); }
      #pins .pin, #pins .cm { position: fixed; display: none; pointer-events: auto; cursor: pointer; z-index: 2147483599; min-width: 18px; height: 18px;
        padding: 0 5px; border-radius: 9px; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; white-space: nowrap;
        filter: drop-shadow(0 1px 2px rgba(0,0,0,.3)); transform: translate(-100%, -100%); }
      #pins .pin { background: #fff; color: var(--b700); box-shadow: inset 0 0 0 1.5px var(--b500); }
      #pins .pin.base { background: var(--g500); color: #fff; box-shadow: none; }
      #pins .pin.on { background: var(--b500); color: #fff; box-shadow: none; }
      #pins .cm { background: var(--blue); color: #fff; transform: translate(0, -100%); }
      #pins .cm .ic { margin-right: 2px; }
      /* 담아 둔 코멘트 자리. 목록 번호와 같은 번호. 클릭은 그대로 아래로 지나간다 */
      #pins .q { position: fixed; display: none; pointer-events: none; z-index: 2147483599; transform: translate(-100%, 0); filter: drop-shadow(0 1px 2px rgba(0,0,0,.3)); }
      #pins .q, #tray .q { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--g900); color: #fff;
        font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; white-space: nowrap; }
    </style>
    <div id="hover"></div><div id="mark"></div><div id="sel"></div><div id="pins"></div>
    <div id="cbar">코멘트 모드 · 달 곳을 누르거나 드래그해서 범위를 잡으세요 · Esc로 끝내기</div>
    <div id="composer"></div>
    <div id="tray" aria-label="담아 둔 코멘트"></div>
    <div id="toast" role="status"></div>
    <div id="fabs">
      <button id="cfab" type="button">${아이콘('말풍선')}코멘트 달기</button>
      <button id="fab" type="button"><span id="fabText">화면정의서 보기</span><span class="n" id="fabN"></span></button>
    </div>
    <div id="kit" hidden><button id="kitBtn" type="button" title="이 기획 도구에 바라는 점을 남깁니다">도구 개선 요청</button><div id="kitBox"></div></div>
    <aside id="panel" aria-label="화면정의서">
      <div class="head">
        <div class="tabs" id="tabs"><button class="tab on" data-tab="spec" type="button">화면정의서</button><button class="tab" data-tab="guide" id="guideTab" type="button" hidden>확인 순서</button><button class="tab" data-tab="cmt" id="cmtTab" type="button">코멘트</button></div>
        <h2 id="title"></h2>
        <p class="path" id="path"></p>
      </div>
      <div class="tools" id="tools">
        <select id="plan" title="기획 건"></select>
        <button id="patch" type="button" title="이 건이 develop 에서 바꾼 프론트 코드를 받습니다. develop 에서 git apply --3way 로 얹습니다 · 기획 레포 Reporter 권한 필요">코드 받기</button>
        <button id="publish" type="button" title="화면정의서와 데모 화면을 다시 묶어 공유 링크에 올립니다 (npm run bundle → deploy)">공유 링크에 올리기</button>
        <span id="mocks" style="display:contents"></span>
      </div>
      <div class="body" id="body"></div>
      <p class="credit">live-spec · Copyright © 2026 Dayoung Ko</p>
    </aside>
  `

  const $ = (id) => root.getElementById(id)
  const panel = $('panel')
  const fab = $('fab')
  const body = $('body')
  const hover = $('hover')
  const mark = $('mark')
  const sel = $('sel')
  const cbar = $('cbar')
  const composer = $('composer')
  const tray = $('tray')
  const toast = $('toast')
  let 알림타이머 = 0
  function 알림(text) {
    toast.textContent = text
    toast.classList.add('on')
    clearTimeout(알림타이머)
    알림타이머 = setTimeout(() => toast.classList.remove('on'), 5000)
  }

  /* ---------------- 스펙 불러오기 ---------------- */

  let 정적스펙 = null
  const 경로맞나 = (pattern, pathname) => {
    if (!pattern) return false
    const trim = (x) => x.replace(/\/+$/, '')
    if (!pattern.includes('*')) return trim(pattern) === trim(pathname)
    const a = trim(pattern).split('/')
    const b = trim(pathname).split('/')
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] === '**') return true
      if (a[i] === '*') continue
      if (a[i] !== b[i]) return false
    }
    return a.length === b.length
  }

  // 화면을 옮기면 코멘트도 5초를 기다리지 않고 그 화면(메뉴) 것으로 바로 바꾼다. 스펙을 새로 읽은 뒤 한 번만
  let 코멘트경로 = location.pathname
  const 옮겼으면코멘트 = () => {
    if (lastRoute === 코멘트경로) return
    코멘트경로 = lastRoute
    fetchComments()
  }

  // 다른 화면으로 옮겼으면 그 화면에서 고른 것과 등록 전 초안은 의미가 없다.
  // 쓰던 작성 창도 닫는다. 두면 옛 화면의 자리를 새 주소로 올린다
  const 화면바뀜 = (here) => {
    if (here === lastRoute) return
    선택 = null
    초안 = null
    작성닫기()
  }

  // 기획 건 스펙이 기존 기획안 항목까지 합쳐 적었으면(merged: true) 같은 주소의 develop 기획안 스펙은 뺀다. 번호가 한 벌만 남게
  const 합친것빼기 = (list) => list.filter((s) => s.plans || !list.some((p) => p.plans && p.merged && p.route === s.route))

  // 이 건이 손댄 화면 전부(주소별). 손대지 않은 화면에서 어디를 보면 되는지 알리는 데 쓴다. 한 번만 읽는다
  let 손댄화면 = null
  let 손댄화면읽는중 = false
  async function 손댄화면읽기() {
    if (손댄화면 || 손댄화면읽는중 || !건가지()) return
    손댄화면읽는중 = true
    try {
      // 공유 링크는 화면 스펙을 읽기 전에 불릴 수 있다. 비어 있는 채로 읽으면 0개로 굳으니 직접 읽는다
      if (혼자서) 정적스펙 ??= await (await fetch(정적('specs-by-route.json'))).json()
      const 전부 = 혼자서 ? Object.values(정적스펙).flat() : await (await fetch(`${BASE}/all.json`)).json()
      const 표 = new Map()
      for (const s of 전부) {
        if (!이건스펙(s) || !s.elements?.length) continue
        const g = 표.get(s.route) ?? { route: s.route, screen: s.screen, views: [] }
        if (s.view) g.views.push(s.view)
        표.set(s.route, g)
      }
      손댄화면 = [...표.values()]
      renderPanel(true)
    } catch {
      /* 프록시가 잠깐 안 뜬 상태. 다음 그릴 때 다시 */
    } finally {
      손댄화면읽는중 = false
    }
  }
  async function fetchSpecs() {
    if (혼자서) {
      if (!정적스펙) 정적스펙 = await (await fetch(정적('specs-by-route.json'))).json()
      // 지금 경로에서 앞에 붙은 배포 폴더를 떼고 맞춰본다
      const here = location.pathname
      const 골라낸 = Object.entries(정적스펙)
        .filter(([route]) => 경로맞나(route, here) || 경로맞나(route, here.slice(here.indexOf('/', 1)) || here))
        .flatMap(([, v]) => v)
        .filter((s) => !s.plans || 이건스펙(s)) // 다른 건 전용 스펙은 뺀다
      const text = JSON.stringify(골라낸)
      if (text === specsRaw && here === lastRoute) return
      화면바뀜(here)
      specsRaw = text
      lastRoute = here
      specs = 합친것빼기(골라낸)
      rebuild()
      옮겼으면코멘트()
      return
    }
    try {
      // 보낼 때의 주소로 적는다. 기다리는 사이 화면을 옮기면 이 답은 옛 화면 것이다
      const here = location.pathname
      const res = await fetch(`${BASE}/specs.json?route=${encodeURIComponent(here)}`)
      // 실패한 답이나, 기다리는 사이 화면을 옮겨 버린 옛 답은 버린다. 다음 주기에 다시 읽는다
      if (!res.ok || here !== location.pathname) return
      const text = await res.text()
      if (text === specsRaw && here === lastRoute) return
      화면바뀜(here)
      specsRaw = text
      lastRoute = here
      specs = 합친것빼기(JSON.parse(text))
      rebuild()
      옮겼으면코멘트()
    } catch {
      /* 프록시가 잠깐 안 뜬 상태. 다음 주기에 다시 시도한다 */
    }
  }

  /* ---------------- 코멘트 (깃랩 이슈) ---------------- */

  // 코멘트 하나가 깃랩 이슈 하나가 되고, 이 메뉴 이름이 라벨(메뉴::대시보드)이 된다.
  // 같은 화면은 늘 같은 라벨이어야 걸러 보기가 되므로 이 표(.env 의 MENU_ROUTES, 주소 첫 조각=메뉴)로만 정한다. 표에 없으면 '기타'.
  // 공유 링크는 주소 앞에 배포 폴더가 붙을 수 있어 둘째 조각까지 본다.
  const 주소메뉴 = Object.fromEntries(짝들(설정.menus))
  const 메뉴 = () => {
    const [a, b] = location.pathname.split('/').slice(1)
    return [a, b].map((k) => Object.hasOwn(주소메뉴, k) && 주소메뉴[k]).find(Boolean) || '기타'
  }
  const 메뉴of = () => 메뉴()
  const 불러올메뉴 = () => [...new Set([메뉴(), ...specs.map(메뉴of)])]
  // 이슈 제목은 QA 이슈처럼 '[메뉴] 화면 경로 - 항목'. 어디에 단 코멘트인지만 적고 코멘트 글은 본문에만 둔다
  const 항목이름 = (element, route) => (element.kbItem && !element.kbItem.missing ? element.kbItem.name : (element.name ?? route))
  const 화면이름 = (spec) => String((spec?.plans ? spec.screen : spec?.title) ?? '').replace(/\s+/g, ' ').trim()
  const 제목 = (menu, 화면, 항목) => {
    const 경로 = 화면.startsWith(`${menu} > `) ? 화면.slice(menu.length + 3) : 화면
    return `[${menu}] ${경로 ? `${경로} - ` : ''}${항목}`.slice(0, 120)
  }
  // 새 이슈로 올릴 코멘트. 패널과 작성 창이 같이 쓴다. screen·item 은 이슈 본문의 '위치' 칸에 들어간다
  // since: 페이지를 연 시각(앱 안 화면 이동으로는 바뀌지 않는다). 도구가 그 뒤로 답한 목업만 꼬리표에 붙인다
  const 새코멘트 = (t, text) => {
    const menu = 메뉴of(t.spec)
    const route = location.pathname
    const screen = 화면이름(t.spec)
    const item = String(항목이름(t.element, route)).replace(/\s+/g, ' ').trim()
    return { menu, title: 제목(menu, screen, item), screen, item, specId: t.element.id, route, body: text, at: t.element.at ?? null, since: Math.floor(performance.timeOrigin) }
  }
  let 코멘트오류 = null // 마지막으로 불러오기에 실패한 이유. 지난 목록은 그대로 둔다
  let 해결권한 = true // 공유 링크에서 정해 둔 계정(GITLAB_RESOLVERS)이 아니면 false. [해결]·[다시 열기]를 숨긴다

  // 공유 링크에는 서버가 없다. 브라우저가 깃랩에 직접 말한다 (보는 사람 계정으로).
  const 메뉴코멘트 = async (menu) => {
    if (혼자서) return window.__pkGitlab.comments(menu)
    const res = await fetch(`${BASE}/comments?menu=${encodeURIComponent(menu)}`)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.message ?? `코멘트를 불러오지 못했습니다 (${res.status})`)
    return data
  }
  let 부른차례 = 0
  let 적용차례 = 0

  async function fetchComments() {
    const 차례 = ++부른차례
    const menus = 불러올메뉴()
    const next = new Map()
    try {
      const all = await Promise.all(menus.map(메뉴코멘트))
      // 더 나중에 부른 결과가 이미 들어왔거나, 기다리는 사이 다른 메뉴로 옮겨 갔으면 이 결과는 버린다
      if (차례 < 적용차례 || menus.join() !== 불러올메뉴().join()) return
      적용차례 = 차례
      코멘트오류 = null
      const off = all.find((d) => d.off)
      if (off) {
        commentsOff = off.message
        로그인필요 = Boolean(off.needLogin)
        threadsBySpec = new Map()
      } else {
        commentsOff = null
        로그인필요 = false
        해결권한 = all.every((d) => d.canResolve !== false)
        menus.forEach((m, i) => (메뉴목록주소[m] = all[i].listUrl))
        for (const t of all.flatMap((d) => d.threads ?? [])) {
          if (!t.specId) continue
          const list = next.get(t.specId) ?? []
          list.push(t)
          next.set(t.specId, list)
        }
        threadsBySpec = next
      }
    } catch (err) {
      // 지난 목록은 그대로 두고 다음 주기에 다시. 더 나중 것이 이미 잘 들어왔으면 이 실패는 묻는다
      if (차례 >= 적용차례) 코멘트오류 = String(err.message).slice(0, 120)
    }
    // 임의 코멘트가 새로 생기거나 사라졌으면 목록을 다시 만든다.
    // 스펙을 먼저 읽고 목록을 만든 뒤에 코멘트가 도착하므로, 여기서 한 번 더 손봐야 한다.
    const 지금 = adhocElements()
      .map((e) => e.id)
      .sort()
      .join('|')
    if (지금 !== adhocKeys) {
      adhocKeys = 지금
      rebuild()
      return
    }
    renderPanel()
  }

  const unresolvedOf = (element) =>
    (threadsBySpec.get(element.id) ?? []).filter((t) => !t.resolved).length

  /** 등록·답글·해결. 돌려받는 값의 captureDropped 는 캡처를 깃랩에 못 올려 글만 올렸다는 뜻. 여러 건을 잇달아 올릴 때는 다시읽기 = false 로 두고 끝에 한 번 읽는다 */
  async function postComment(payload, path = '', 다시읽기 = true) {
    let data
    if (혼자서) data = await window.__pkGitlab.post(payload, path)
    else {
      const res = await fetch(`${BASE}/comments${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      data = await res.json().catch(() => ({}))
      if (!res.ok) throw Object.assign(new Error(data.message ?? '등록하지 못했습니다'), { created: data.created })
      if (data.off) throw new Error(data.message ?? '코멘트 기능이 꺼져 있습니다') // 프록시가 토큰 없이 다시 뜬 경우. 올린 걸로 치지 않는다
    }
    if (다시읽기) await fetchComments()
    return data
  }

  /* ---------------- 항목 목록 만들기 ---------------- */

  // 번호는 기획안의 그 번호다. 따로 매기지 않는다.
  // 직접 쓴 스펙은 이름 앞에 [3] 처럼 번호를 붙여 두므로 그 번호를 쓰고, 그것도 없으면 + 로 표시한다.
  // 드래그로 잡은 범위·찍은 자리는 번호가 없어 라벨Html 이 아이콘으로 그린다
  const 번호표 = /^\s*\[(\w{1,4})\]\s*/
  const labelOf = (element) =>
    element.region
      ? ''
      : element.adhoc
        ? ''
        : element.kbItem && !element.kbItem.missing
          ? String(element.kbItem.marker)
          : (String(element.name ?? '').match(번호표)?.[1] ?? '+')
  const 라벨Html = (element) => (element.region ? 아이콘('범위', 12) : element.adhoc ? 아이콘('말풍선', 12) : esc(labelOf(element)))
  // 기획 건 스펙의 change: 값. 이미 만든 화면에 얹는 기획이라 항목마다 더할 것인지 고칠 것인지 적는다
  const 변경표 = { 추가: 'add', 변경: 'mod', 그대로: 'keep' }
  const 변경Html = (element) =>
    element.change in 변경표 ? `<span class="chg ${변경표[element.change]}">${esc(element.change)}</span>` : ''

  /** 스펙에 없는 자리에 달린 코멘트를, 저장해둔 위치로 되살려 목록에 넣는다 */
  function adhocElements() {
    const seen = new Map()
    for (const [specId, list] of threadsBySpec) {
      if (!specId.startsWith('adhoc-')) continue
      const 첫 = list.find((t) => t.at)
      // 스펙에 없는 자리에 단 것은 단 화면에서만 띄운다 (같은 메뉴의 다른 화면에 섞이지 않게)
      if (!첫 || 첫.route !== location.pathname || seen.has(specId)) continue
      const at = 첫.at
      const 범위 = Boolean(at.box && at.el)
      const 안쪽 = 범위 ? (at.el.name ?? at.el.text ?? at.el.css ?? '화면') : (at.name ?? at.text ?? at.css ?? '찍은 요소')
      const 이름 = 범위 ? `${String(안쪽).slice(0, 20)} 안 범위` : String(안쪽)
      seen.set(specId, {
        id: specId,
        name: 이름.length > 34 ? 이름.slice(0, 34) + '…' : 이름,
        locator: at,
        at,
        region: 범위,
        adhoc: true,
      })
    }
    return [...seen.values()]
  }

  // 범위는 요소가 아니라 사각형이라 position() 이 at 으로 직접 잰다
  const 찾기 = (element) => (element.region ? [] : resolve(element))
  // 지금 화면에 보이는가. 패널에는 보이는 항목만 둔다(피그마 프레임 하나 = 지금 화면 하나).
  // 서랍·창이 열리면 뒤 화면은 aria-hidden 이 붙어 빠지고 서랍 항목만 남는다. css 로 찾은 요소도 같이 거른다
  const 보이나 = (t) =>
    t.element.region || Boolean(t.el?.isConnected && !t.el.closest('[aria-hidden="true"]') && t.el.getClientRects().length)
  // 요소를 가두는 상자들(overflow 가 visible 이 아닌 조상). 핀()이 이 밖으로 스크롤된 요소의 핀을 숨긴다
  const 가두는상자 = (el) => {
    const list = []
    for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') list.push(p)
    }
    return list
  }

  function rebuild() {
    adhoc = adhocElements()
    if (초안 && adhoc.some((e) => e.id === 초안.id)) 초안 = null // 등록됐으면 초안은 끝
    targets = []
    const 묶음 = [...specs]
    const 끝 = [...adhoc, ...(초안 ? [초안] : [])]
    if (끝.length) 묶음.push({ title: '코멘트가 달린 곳', elements: 끝 })
    for (const spec of 묶음) {
      for (const element of spec.elements ?? []) {
        const found = 찾기(element)
        const t = { el: found[0] ?? null, count: found.length, element, spec }
        t.vis = 보이나(t)
        t.가둠 = 가두는상자(t.el)
        targets.push(t)
      }
    }
    if (선택 && !targets.some((t) => t.element.id === 선택)) 선택 = null
    renderPanel(true)
  }

  // 화면이 바뀌면(서랍·창 열림, 라우팅) 요소를 다시 찾아야 한다. 1초에 두 번이면 충분하다.
  setInterval(() => {
    if (location.pathname !== lastRoute) {
      fetchSpecs()
      return
    }
    let 달라짐 = false
    for (const t of targets) {
      const found = 찾기(t.element)
      const el = found[0] ?? null
      const vis = 보이나({ ...t, el })
      if (el !== t.el) t.가둠 = 가두는상자(el)
      if (el !== t.el || found.length !== t.count || vis !== t.vis) {
        Object.assign(t, { el, count: found.length, vis })
        달라짐 = true
      }
    }
    // 담아 둔 코멘트의 자리도 다시 찾는다. 화면을 옮겼다 오거나 앱이 그 요소를 새로 그리면 예전 요소는 떨어져 나간다
    for (const x of 담음) {
      if (x.route !== location.pathname || x.t.element.region || x.t.el?.isConnected) continue
      x.t.el = 찾기(x.t.element)[0] ?? null
      x.t.가둠 = 가두는상자(x.t.el)
    }
    if (달라짐) renderPanel()
  }, 500)

  /* ---------------- 패널 그리기 ---------------- */

  const 시각 = (iso) => {
    try {
      return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    } catch {
      return ''
    }
  }

  function itemHtml(t) {
    const { element, count } = t
    const kb = element.kbItem
    const 연결 = Boolean(kb && !kb.missing)
    // 코드를 보며 직접 쓴 신규 기획: 기획안에 없고 스펙에 설명을 적어 둔 것
    const 직접 = !kb && Boolean(element.description || element.behavior || element.states?.length || element.now || element.dev?.length || element.why)
    const on = element.id === 선택
    const 미해결 = unresolvedOf(element)
    // 스펙에 적은 요소 이름이 먼저다. 기획안 항목 하나에 요소 여럿이 걸리면 기획안 이름만으로는 구분이 안 된다
    const 이름 = String(element.name ?? (연결 ? kb.name : element.id) ?? '이름 없음').replace(번호표, '')
    const 상태 = element.region
      ? ''
      : count === 0
        ? '<span class="tag lost">화면에 없음</span>'
        : count > 1
          ? `<span class="tag">화면에 ${count}곳</span>`
          : ''

    // 기획안에 연결된 항목은 기획안 원문으로, 직접 쓴 항목은 스펙에 적은 설명·동작·상태로 본문을 짠다.
    // 피그마 링크와 추출일은 항목마다 되풀이하지 않고 맨 위 개요에 한 번만 둔다.
    let 본문 = ''
    if (연결) 본문 = 글(kb.desc, [kb.name, element.name, 이름]) || '<p class="none">기획안에 설명이 비어 있습니다.</p>'
    else if (kb)
      // 번호를 못 찾은 건 스펙 쪽 사정이라 읽는 사람에게는 한 줄로만. 내부 키는 마우스를 올리면 보인다
      본문 =
        kb.reason === 못찾음
          ? `<p class="none" title="${esc(`${kb.key} · ${kb.reason}`)}">피그마 기획안과 아직 연결되지 않았습니다.</p>`
          : `<p class="none">${esc(kb.reason)}</p>`
    else if (직접) {
      // 기획 건 항목은 피그마 설명칸 순서로: develop 지금 모습 → 바꿀 규칙(": " 줄) → 개발 확인 → 왜(접어 둠)
      const 목록 = (list) => `<ul>${list.map((s) => `<li>${인라인(s)}</li>`).join('')}</ul>`
      if (element.now) 본문 += `<p class="kv now"><b>지금</b>${인라인(element.now)}</p>`
      본문 += 글([element.description, element.behavior].filter(Boolean).join('\n'))
      if (element.states?.length) 본문 += 목록(element.states)
      if (element.dev?.length) 본문 += `<p class="sub dev">개발 확인</p>${목록(element.dev)}`
      if (element.why) 본문 += `<details class="why" data-k="why-${esc(element.id)}"><summary>이렇게 정한 이유</summary>${글(element.why)}</details>`
    } else if (!element.adhoc) 본문 = '<p class="none">기획안에 없는 항목입니다.</p>'
    if (본문) 본문 = `<div class="desc">${본문}</div>`

    const 고침 = 고칠수있나(t.spec) ? `<div class="fixrow"><button class="fix" type="button" data-fix="${esc(element.id)}">화면정의서 고치기</button></div>` : ''
    const more = on
      ? `<div class="more">${고침}${kb && !kb.missing && !혼자서 ? '<div class="hist"><h5>이력</h5><button class="load" type="button">기획안 변경 이력 보기</button></div>' : ''}${cmtHtml(t)}</div>`
      : ''

    return `<div class="item${on ? ' on' : ''}" data-id="${esc(element.id)}">
      <div class="h"><span class="num${element.adhoc ? ' adhoc' : 연결 ? '' : 직접 ? ` own ${변경표[element.change] ?? ''}` : ' nokb'}">${라벨Html(element)}</span>${변경Html(element)}
        <span class="name">${esc(이름)}</span>${미해결 ? `<span class="badge">${미해결}</span>` : ''}${상태}</div>
      ${본문}${more}
    </div>`
  }

  // 코멘트 한 줄. 화면 캡처가 붙어 있으면 링크로 (깃랩에 로그인한 브라우저에서 열린다)
  const noteHtml = (n) =>
    `<p class="note"><span class="who">${esc(n.author)} · ${esc(시각(n.at))}</span>${
      n.image ? ` <a class="pic tags" href="${esc(n.image)}" target="_blank" rel="noreferrer">${아이콘('그림', 12)} 캡처</a>` : ''
    }<br><span class="txt">${esc(n.body)}</span></p>`

  // 코멘트 이슈 하나. 첫 글 · 접힌 답글 · 어느 갈래에서 썼는지 · 답글/해결/깃랩. 항목 펼침과 코멘트 탭이 같이 쓴다
  const 스레드Html = (x) => `<div class="thread${x.resolved ? ' done' : ''}" data-did="${esc(x.id)}">
            ${noteHtml(x.notes[0])}
            ${x.notes.length > 1 ? `<details class="replies" data-k="rep-${esc(x.id)}"><summary>답글 ${x.notes.length - 1}개</summary>${x.notes.slice(1).map(noteHtml).join('')}</details>` : ''}
            ${x.sha || x.mock?.length ? `<p class="tags">${[x.branch && x.sha ? `${x.branch}@${x.sha}` : x.sha, x.mock?.length && `목업 응답을 보고 씀: ${x.mock.join(', ')}`].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
            <div class="acts">
              <button class="ghost reply" type="button">답글</button>
              ${해결권한 ? `<button class="ghost resolve" type="button">${x.resolved ? '다시 열기' : '해결'}</button>` : ''}
              ${x.resolved && x.closedBy ? `<span class="tags">${esc(x.closedBy)} 해결</span>` : ''}
              ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noreferrer" class="tags">${호스트} #${esc(x.id)} 열기${아이콘('바깥', 11)}</a>` : ''}
            </div></div>`

  function cmtHtml(t) {
    const { element, spec } = t
    if (commentsOff) {
      return `<div class="cmt"><h5>코멘트</h5><p class="hint">${esc(commentsOff)}</p>${
        로그인필요 ? '<button class="gl-login" type="button">깃랩 계정으로 로그인</button>' : ''
      }</div>`
    }
    const 이메뉴 = 메뉴of(spec)
    const threads = threadsBySpec.get(element.id) ?? []
    // 코멘트가 많아도 항목이 끝없이 길어지지 않게: 미해결은 셋까지 펼치고 나머지와 해결된 것은 접는다. 답글도 접는다
    const 열린 = threads.filter((x) => !x.resolved)
    const 닫힌 = threads.filter((x) => x.resolved)
    const 접기 = (k, 제목, list) => (list.length ? `<details class="more" data-k="${k}-${esc(element.id)}"><summary>${제목}</summary>${list.map(스레드Html).join('')}</details>` : '')
    return `<div class="cmt"><h5>코멘트 ${threads.length ? `· ${열린.length}건 미해결` : ''}</h5>
      ${열린.slice(0, 3).map(스레드Html).join('')}
      ${접기('more', `미해결 ${열린.length - 3}건 더`, 열린.slice(3))}
      ${접기('done', `해결된 코멘트 ${닫힌.length}건`, 닫힌)}
      <div class="acts"><button class="write" type="button">${아이콘('말풍선', 13)}이 자리에 코멘트</button><span class="hint">메뉴::${esc(이메뉴)}${메뉴목록주소[이메뉴] ? ` · <a href="${esc(메뉴목록주소[이메뉴])}" target="_blank" rel="noreferrer">이 메뉴 코멘트 모두 보기${아이콘('바깥', 11)}</a>` : ''}</span></div>
      <p class="err">${esc(코멘트오류 ?? '')}</p>
    </div>`
  }

  /* ---------------- 코멘트 탭: 이 화면에 달린 코멘트 모두 ---------------- */
  // 화면의 항목(요소·찍은 자리)마다 달린 코멘트를 한 목록으로. 검색칸은 내용·작성자·항목 이름으로 거른다
  let 코멘트검색 = ''
  function 이화면코멘트() {
    const 본 = new Set()
    const 줄 = []
    for (const t of targets) {
      if (본.has(t.element.id)) continue
      본.add(t.element.id)
      for (const x of threadsBySpec.get(t.element.id) ?? []) 줄.push({ t, x })
    }
    return 줄
  }
  const 미해결수 = () => 이화면코멘트().filter(({ x }) => !x.resolved).length
  function 코멘트목록Html() {
    const 모두 = 이화면코멘트()
    if (!모두.length) return '<p class="empty">이 화면에 달린 코멘트가 없습니다. 오른쪽 아래 [코멘트 달기]를 켜고 화면을 찍으면 남길 수 있습니다.</p>'
    const q = 코멘트검색.trim().toLowerCase()
    const 맞음 = q
      ? 모두.filter(({ t, x }) => [항목이름(t.element, location.pathname), ...x.notes.flatMap((n) => [n.author, n.body])].join(' ').toLowerCase().includes(q))
      : 모두
    if (!맞음.length) return `<p class="empty">'${esc(코멘트검색.trim())}'에 맞는 코멘트가 없습니다.</p>`
    const 카드 = ({ t, x }) =>
      `<div class="citem" data-id="${esc(t.element.id)}"><button class="cgo" type="button" data-go="${esc(t.element.id)}" title="화면정의서에서 이 항목 보기"><span class="num${t.element.adhoc ? ' adhoc' : t.spec.plans ? ` own ${변경표[t.element.change] ?? ''}` : ''}">${라벨Html(t.element)}</span>${esc(String(항목이름(t.element, location.pathname)).replace(번호표, ''))}</button><div class="cmt">${스레드Html(x)}<p class="err"></p></div></div>`
    const 열린 = 맞음.filter(({ x }) => !x.resolved)
    const 닫힌 = 맞음.filter(({ x }) => x.resolved)
    return `<p class="cmeta">${q ? `찾은 코멘트 ${맞음.length}건 · ` : ''}이 화면 코멘트 ${모두.length}건 · 미해결 ${모두.filter(({ x }) => !x.resolved).length}${
      메뉴목록주소[메뉴()] ? ` · <a href="${esc(메뉴목록주소[메뉴()])}" target="_blank" rel="noreferrer">이 메뉴 코멘트 모두 보기${아이콘('바깥', 11)}</a>` : ''
    }</p>${열린.map(카드).join('')}${닫힌.length ? `<details class="more" data-k="cdone"><summary>해결된 코멘트 ${닫힌.length}건</summary>${닫힌.map(카드).join('')}</details>` : ''}`
  }
  // 검색칸은 다시 그려도 남겨 둔다(글자를 치는 중에 코멘트가 새로 들어와도 입력이 끊기지 않게). 목록만 갈아 끼운다
  function 코멘트탭그리기() {
    if (commentsOff) {
      body.innerHTML = `<section class="clist"><p class="hint">${esc(commentsOff)}</p>${로그인필요 ? '<button class="gl-login" type="button">깃랩 계정으로 로그인</button>' : ''}</section>`
      return
    }
    if (!body.querySelector('.clist .csearch')) {
      body.innerHTML = `<section class="clist"><input class="csearch" type="search" placeholder="코멘트 검색 (내용, 작성자, 항목)" aria-label="코멘트 검색" value="${esc(코멘트검색)}"><div class="cres"></div></section>`
    }
    body.querySelector('.cres').innerHTML = 코멘트목록Html()
    for (const d of body.querySelectorAll('details[data-k]')) if (d.dataset.k in 펼침) d.open = 펼침[d.dataset.k]
  }
  body.addEventListener('input', (e) => {
    if (!e.target.matches('.csearch')) return
    코멘트검색 = e.target.value
    코멘트탭그리기()
  })

  let 그린지문 = ''
  /** 패널 전체를 다시 그린다. 내용이 그대로면 건너뛴다(force 면 그대로라도 그린다) */
  function renderPanel(force = false) {
    if (고치는중) return
    const 지문 = JSON.stringify([
      commentsOff, 로그인필요, 코멘트오류, [...threadsBySpec], Object.keys(메뉴목록주소),
      targets.map((t) => [t.element.id, t.count, t.vis]), 선택, 초안?.id, specs.map((s) => s.title), Boolean(가이드), 탭, open,
    ])
    if (!force && 지문 === 그린지문) return
    그린지문 = 지문
    const top = body.scrollTop

    // 지금 화면에 보이는 항목만. 서랍을 열면 서랍 항목만, 닫으면 페이지 항목만 남는다
    const 보이는 = targets.filter((t) => t.vis)
    const 건 = 보이는.filter((t) => t.spec.plans)
    const 코멘트자리 = 보이는.filter((t) => t.element.adhoc)
    const 기존 = 보이는.filter((t) => !t.spec.plans && !t.element.adhoc)
    // 이 주소에서 서랍·창을 열어야 보이는 기획 건 화면. 어디를 열면 되는지 알린다
    const 밖 = specs.filter((s) => s.plans && s.open && !건.some((t) => t.spec === s))
    // 기획 건 가지인데 이 주소에 그 건 스펙이 없다 = 이 건이 손대지 않은 화면. develop 기획안 번호를 찍지 않는다(이 가지에서 바뀐 줄 알까 봐).
    // 그 건 화면정의서를 아직 하나도 안 썼으면(손댄 화면 0개) 예전처럼 develop 기획안을 보인다. 스펙을 처음 읽기 전에도 판단하지 않는다
    if (건가지() && !손댄화면) 손댄화면읽기()
    const 건스펙있음 = specs.some((s) => s.plans && !참고뿐(s))
    const 안바뀐 = Boolean(손댄화면?.length) && specsRaw !== '' && !건스펙있음

    // 머리 제목은 지금 보이는 화면 이름. 기획 건 화면이면 그 스펙의 screen, 아니면 develop 기획안 제목
    const 머리 = 건[0]?.spec ?? 기존[0]?.spec
    $('title').textContent =
      (머리?.plans ? 머리.screen : 머리?.title) ??
      specs.find((s) => !s.plans && s.elements?.length)?.title ??
      specs.find((s) => s.screen)?.screen ??
      '이 화면'
    $('path').textContent = location.pathname + (브랜치 ? ` · ${브랜치}` : '')
    // 닫혀 있을 때 버튼은 이 화면에서 바뀌는 곳 수를 보인다. 패널을 열지 않아도 볼 게 있는지 알게
    $('fabText').textContent = open ? '화면정의서 닫기' : 안바뀐 ? '바뀐 곳 없음' : 건.length ? `바뀐 곳 ${건.length}` : '화면정의서 보기'
    $('fabN').textContent = !open && !안바뀐 && !건.length && 보이는.length ? String(보이는.length) : ''
    $('fab').classList.toggle('off', 안바뀐 && !open)

    // 데모 확인 순서는 따로 탭. 확인 순서가 없는 갈래(develop)는 탭이 없다
    const gt = $('guideTab')
    gt.hidden = !가이드?.screens?.length
    gt.textContent = '확인 순서'
    // 코멘트 탭 글자는 이 화면의 미해결 코멘트 수
    const 남은코멘트 = commentsOff ? 0 : 미해결수()
    $('cmtTab').textContent = `코멘트${남은코멘트 ? ` ${남은코멘트}` : ''}`
    // 확인 순서를 아직 못 읽었으면 화면정의서를 보인다. 탭 값은 그대로 둬 다 읽으면 고른 탭으로 돌아간다
    const 보는탭 = 탭 === 'guide' && gt.hidden ? 'spec' : 탭
    for (const x of $('tabs').children) x.classList.toggle('on', x.dataset.tab === 보는탭)
    if (보는탭 === 'guide') {
      body.innerHTML = 가이드Html()
      body.scrollTop = top
      return
    }
    if (보는탭 === 'cmt') {
      코멘트탭그리기()
      body.scrollTop = top
      return
    }

    // 순서는 피그마 설명칸과 같다: 기획 건의 페이지 설명 → 번호 항목. 그 아래 이 화면 밖에서 바뀌는 곳, 코멘트를 단 자리.
    // develop 기획안은 맨 아래. 기획 건 화면이면 접어 둔다(번호가 둘 섞이지 않게)
    const 묶어 = (list, 머리Html) => {
      let s = ''
      let 지난 = null
      for (const t of list) {
        if (t.spec !== 지난) s += 머리Html(t.spec)
        지난 = t.spec
        s += itemHtml(t)
      }
      return s
    }
    // 손대지 않은 화면이면 번호 대신 이 건이 손댄 화면 목록. develop 기획안은 접어 두기만(펼치면 그때 번호가 찍힌다)
    let html = 개정Html() + 공통Html() + (안바뀐 ? 손댄화면Html() : 묶어(건, 건머리Html))
    if (밖.length) html += 밖Html(밖, 건.length > 0)
    if (코멘트자리.length) html += `<div class="group">코멘트가 달린 곳</div>${코멘트자리.map(itemHtml).join('')}`
    if (기존.length) {
      const 여럿 = new Set(기존.map((t) => t.spec)).size > 1
      const 기존html = 개요Html(기존) + 묶어(기존, (s) => (여럿 ? `<div class="group">${esc(s.title ?? s.screen ?? '')}</div>` : ''))
      html += 안바뀐
        ? `<details class="base" data-k="base-off"><summary>기존 기획안 항목 ${기존.length} · 바뀐 곳 없음</summary>${기존html}</details>`
        : 건스펙있음
          ? `<details class="base" data-k="${건.length ? 'base1' : 'base0'}"${건.length ? '' : ' open'}><summary>기존 기획안 항목 ${기존.length} · 피그마 번호</summary>${기존html}</details>`
          : 기존html
    }
    if (!보이는.length && !밖.length && !안바뀐)
      html += '<p class="empty">이 화면에 연결된 기획안 항목이 없습니다. 오른쪽 아래 [코멘트 달기]를 누르면 화면 아무 곳에나 코멘트를 남길 수 있습니다.</p>'
    body.innerHTML = html
    for (const d of body.querySelectorAll('details[data-k]')) if (d.dataset.k in 펼침) d.open = 펼침[d.dataset.k]
    body.scrollTop = top
  }

  /** 항목을 고른다. from = 'panel'(목록에서) | 'screen'(화면에서) */
  function select(id, from) {
    if (고치는중) return 알림('고치던 칸을 저장하거나 취소해 주세요')
    선택 = id
    // 고른 항목이 보여야 한다. 확인 순서·코멘트 탭이면 화면정의서로, 접힌 칸(기존 기획안 등) 안이면 편다
    if (탭 !== 'spec') {
      탭 = 'spec'
      쓰기('sessionStorage', 'pk.tab', 탭)
    }
    renderPanel(true)
    const t = targets.find((x) => x.element.id === id)
    const 항목 = body.querySelector(`.item[data-id="${CSS.escape(id)}"]`)
    const 접힘 = 항목?.closest('details')
    if (접힘) 접힘.open = true
    if (from === 'panel') t?.el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    else 항목?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    position()
  }

  // 목록 안의 클릭은 전부 여기서 받는다 (항목 선택 · 이력 · 코멘트 버튼 · 코멘트 카드의 항목 보기 · 확인 순서 묶음 접기)
  // ---------------- 패널에서 화면정의서 고치기 ----------------
  // 내 컴퓨터에서 띄운 도구(npm run dev)에서만. 프록시가 그 건 갈래의 YAML 에 바로 쓴다(proxy/specs.js 고치기). 공유 링크에는 쓸 서버가 없다
  // 합본(covers:)은 고치지 않는다. 갈래 사본이라 여기서 고치면 정본인 원래 갈래와 갈라진다
  const 합본 = Boolean(window.__PK_PLAN?.covers)
  const 고칠수있나 = (spec) => !혼자서 && !합본 && Boolean(spec?.plans && spec._file)
  const 가이드고칠수있나 = () => !혼자서 && !합본 && Boolean(가이드?._file)
  const 고칠칸 = {
    항목: [['name', '이름', 'input'], ['change', '구분', 'select'], ['now', '지금 (develop 모습)'], ['description', '설명'], ['dev', '개발 확인 · 한 줄에 하나', 'list'], ['why', '이렇게 정한 이유']],
    머리: [['title', '제목', 'input'], ['intro', '페이지 설명']],
    단계: [['do', '할 일', 'input'], ['see', '볼 것 · 한 줄에 하나', 'list']],
    before: [['before', '시작 전에 · 한 줄에 하나', 'list']],
    cannot: [['cannot', '데모로는 확인할 수 없는 것 · 한 줄에 하나', 'list']],
  }
  // 목록 줄에 ': ' 가 들어가 YAML 이 키·값으로 읽은 줄은 원래 글로 되돌려 보인다. 저장하면 따옴표로 감싸 바로잡힌다
  const 줄글 = (x) => (x && typeof x === 'object' ? Object.entries(x).map(([k, v]) => `${k}: ${v}`).join(', ') : String(x ?? ''))
  function 고치기폼(칸, 값) {
    const 상자 = ([k, 이름, 꼴]) => {
      const v = 꼴 === 'list' ? [].concat(값[k] ?? []).map(줄글).join('\n') : String(값[k] ?? '').replace(/\n$/, '')
      const 들 =
        꼴 === 'input'
          ? `<input name="${k}" value="${esc(v)}">`
          : 꼴 === 'select'
            ? `<select name="${k}">${[...(v ? [] : ['']), '추가', '변경', '그대로'].map((o) => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select>`
            : `<textarea name="${k}"${꼴 === 'list' ? ' data-list' : ''} rows="${Math.max(2, v.split('\n').length + 1)}">${esc(v)}</textarea>`
      return `<label>${이름}${들}</label>`
    }
    return `<form class="fixform">${칸.map(상자).join('')}<p class="fixerr" role="alert"></p>
      <div class="fixbtns"><button type="button" data-fixcancel>취소</button><button type="submit">저장</button></div></form>`
  }
  function 고치기열기(btn) {
    const d = btn.dataset
    let 자리, 칸, 값
    if (d.fix !== undefined) {
      const t = targets.find((x) => x.element.id === d.fix)
      if (!t) return
      ;[자리, 칸, 값] = [btn.closest('.item'), 고칠칸.항목, t.element]
      고치는중 = { file: t.spec._file, at: ['elements', { id: t.element.id }] }
    } else if (d.fixhead !== undefined) {
      const spec = specs.find((s) => s._file === d.fixhead)
      if (!spec) return
      ;[자리, 칸, 값] = [btn.closest('.plan'), 고칠칸.머리, spec]
      고치는중 = { file: spec._file, at: [] }
    } else if (d.fixstep !== undefined) {
      const [i, j] = d.fixstep.split('.').map(Number)
      ;[자리, 칸, 값] = [btn.closest('.step'), 고칠칸.단계, 가이드.screens[i].steps[j]]
      고치는중 = { file: 가이드._file, at: ['guide', 'screens', i, 'steps', { n: 값.n }] }
    } else {
      ;[자리, 칸, 값] = [btn.closest('.note'), 고칠칸[d.fixnote], 가이드]
      고치는중 = { file: 가이드._file, at: ['guide'] }
    }
    고치는중.값 = 값 // 연 때 값. 바꾼 칸만 보내고, 그사이 파일에서 바뀌었으면 프록시가 막는다
    자리.classList.add('fixing')
    자리.insertAdjacentHTML('beforeend', 고치기폼(칸, 값))
    자리.querySelector('.fixform :is(input, textarea)')?.focus()
  }
  let 저장중 = false
  body.addEventListener('submit', async (e) => {
    const f = e.target.closest('.fixform')
    if (!f) return
    e.preventDefault()
    const 곳 = 고치는중
    if (!곳 || 저장중) return
    // 바꾼 칸만 보낸다. 손대지 않은 칸까지 다시 쓰면 패널이 다 못 읽은 글(주석으로 읽힌 꼬리 등)이 사라질 수 있다
    const fields = {}
    const was = {}
    for (const x of f.elements) {
      if (!x.name) continue
      const 처음 = x.tagName === 'SELECT' ? ([...x.options].find((o) => o.defaultSelected)?.value ?? '') : x.defaultValue
      if (x.value === 처음) continue
      fields[x.name] = 'list' in x.dataset ? x.value.split('\n') : x.value
      was[x.name] = 곳.값[x.name]
    }
    if (!Object.keys(fields).length) {
      고치는중 = null
      return void renderPanel(true)
    }
    const 단추 = [...f.querySelectorAll('button')]
    단추.forEach((b) => (b.disabled = true))
    저장중 = true
    try {
      const res = await fetch(`${BASE}/edit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: 곳.file, at: 곳.at, fields, was }) })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? `저장하지 못했습니다 (${res.status})`)
    } catch (err) {
      f.querySelector('.fixerr').textContent = err.message
      단추.forEach((b) => (b.disabled = false))
      return
    } finally {
      저장중 = false
    }
    const 가이드였나 = 곳.at[0] === 'guide'
    고치는중 = null
    await (가이드였나 ? 가이드불러오기() : fetchSpecs())
    renderPanel(true)
    알림('저장했습니다. 공유 링크에는 [공유 링크에 올리기]를 눌러야 반영됩니다')
  })
  // 글상자는 쓴 만큼 늘어난다. Ctrl+Enter 로 저장
  body.addEventListener('input', (e) => {
    if (!e.target.matches?.('.fixform textarea')) return
    e.target.style.height = 'auto'
    e.target.style.height = `${e.target.scrollHeight + 2}px`
  })
  body.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.target.closest?.('.fixform')?.requestSubmit()
  })

  body.addEventListener('click', (e) => {
    // 고치는 동안에는 다른 항목을 고르거나 다시 그리지 않는다
    if (고치는중) {
      if (e.target.closest('[data-fixcancel]')) {
        고치는중 = null
        renderPanel(true)
      } else if (!e.target.closest('.fixform')) 알림('고치던 칸을 저장하거나 취소해 주세요')
      return
    }
    const 고칠곳 = e.target.closest('[data-fix], [data-fixhead], [data-fixstep], [data-fixnote]')
    if (고칠곳) return 고치기열기(고칠곳)
    const go = e.target.closest('[data-go]')
    if (go) return select(go.dataset.go, 'panel')
    if (e.target.closest('[data-greset]')) {
      체크 = new Set()
      쓰기('localStorage', 체크키(), '[]')
      return void renderPanel(true)
    }
    const 묶음 = e.target.closest('details[data-g] > summary')?.parentElement
    if (묶음 && !e.target.closest('a')) return void 가이드펼침.set(묶음.dataset.g, !묶음.open)
    if (e.target.closest('.gl-login')) return window.__pkGitlab.login()
    const 카드 = e.target.closest('.citem')
    const item = 카드 ?? e.target.closest('.item')
    if (!item || e.target.closest('a')) return
    const id = item.dataset.id
    if (!카드 && id !== 선택) {
      // '이렇게 정한 이유'를 눌렀으면 고르면서 바로 펼친다. 고르면 패널을 다시 그려 이 펼침이 사라지므로 적어 두고 그린다
      const 이유 = e.target.closest('details.why > summary')?.parentElement
      if (이유) {
        e.preventDefault()
        펼침[이유.dataset.k] = true
        쓰기('sessionStorage', 펼침키, JSON.stringify(펼침))
      }
      if (!e.target.closest('button')) select(id, 'panel')
      return
    }
    const t = targets.find((x) => x.element.id === id)
    if (!t) return
    // 패널에서 쓰는 코멘트·답글도 화면의 그 자리에 작성 창을 연다. 캡처와 기존 코멘트 이어쓰기가 어디서 달든 같게
    const 그자리 = () => {
      let r = 자리(t)
      // 고른 뒤 앱을 스크롤해 요소가 가려졌으면 다시 보이게 한 뒤 잰다. 안 그러면 작성 창이 화면 밖에 뜬다
      if (r && 가려짐(t, r)) {
        t.el?.scrollIntoView({ block: 'center' })
        r = 자리(t)
      }
      return r ? { clientX: r.left, clientY: r.bottom } : { clientX: innerWidth - PANEL_W - 340, clientY: 80 }
    }
    if (e.target.closest('.hist .load')) 이력불러오기(t, item)
    else if (e.target.closest('.cmt .write')) 작성열기(t, 그자리())
    else if (e.target.closest('.thread .resolve')) {
      const box = e.target.closest('.thread')
      보냄(item, () => postComment({ iid: box.dataset.did, resolved: !box.classList.contains('done') }, '/resolve'))
    } else if (e.target.closest('.thread .reply')) 작성열기(t, 그자리(), e.target.closest('.thread').dataset.did)
    else if (e.target.closest('.gl-login')) window.__pkGitlab.login()
  })

  async function 보냄(item, fn) {
    const btns = [...item.querySelectorAll('.cmt button')]
    btns.forEach((b) => (b.style.opacity = '.5'))
    try {
      await fn() // 성공하면 코멘트를 다시 불러오며 패널이 새로 그려진다
    } catch (err) {
      const box = item.querySelector('.cmt .err')
      if (box) box.textContent = String(err.message).slice(0, 160)
      btns.forEach((b) => (b.style.opacity = '1'))
    }
  }

  async function 이력불러오기(t, item) {
    const kb = t.element.kbItem
    const box = item.querySelector('.hist')
    const btn = box.querySelector('.load')
    btn.textContent = '불러오는 중…'
    let d
    try {
      d = await (
        await fetch(
          `${BASE}/history?menu=${encodeURIComponent(kb.menu)}&pageId=${encodeURIComponent(kb.pageId)}&marker=${encodeURIComponent(kb.marker)}`,
        )
      ).json()
    } catch (err) {
      btn.textContent = `이력을 불러오지 못했습니다 (${err.message})`
      return
    }
    if (d.off) {
      box.innerHTML = `<h5>이력</h5><p class="none">${esc(d.message)}</p>`
      return
    }
    if (!d.changes?.length) {
      box.innerHTML = '<h5>이력</h5><p class="none">바뀐 기록이 없습니다.</p>'
      return
    }
    // 재추출하면 내용은 그대로인데 줄바꿈·구분자만 바뀌는 일이 많다.
    // 그대로 줄 단위로 비교하면 전체가 바뀐 것처럼 보여 오해를 부른다.
    // 그래서 줄바꿈과 " : " 를 같은 구분자로 보고 조각 단위로 견준다.
    const 조각 = (text) =>
      (text ?? '')
        .split(/[\r\n]|\s:\s/)
        .map((x) => x.replace(/\s+/g, ' ').replace(/^[:\s]+|[:\s]+$/g, '').trim())
        .filter(Boolean)
    const 줄diff = (before, after) => {
      const a = 조각(before)
      const b = 조각(after)
      const 빠짐 = a.filter((x) => !b.includes(x))
      const 들어옴 = b.filter((x) => !a.includes(x))
      if (!빠짐.length && !들어옴.length) {
        return '<div class="line same">내용은 그대로이고 줄바꿈·구분자만 바뀌었습니다</div>'
      }
      return (
        빠짐.map((l) => `<div class="line del">− ${esc(l)}</div>`).join('') +
        들어옴.map((l) => `<div class="line add">+ ${esc(l)}</div>`).join('')
      )
    }
    box.innerHTML =
      '<h5>이력</h5>' +
      d.changes
        .map(
          (c) => `<div class="rev">
            <div class="when">${esc(c.date.slice(0, 10))} · ${esc(c.author)}</div>
            <div class="msg">${링크걸기(esc(c.subject))}</div>
            ${c.처음 ? '<div class="line same">처음 기록된 시점입니다</div>' : 줄diff(c.before, c.after)}
          </div>`,
        )
        .join('')
  }

  /** 입력창에서 @ 를 치면 프로젝트 멤버를 띄워 고르게 한다. */
  function 멘션달기(ta, cmt) {
    let box = null
    const 닫기 = () => {
      box?.remove()
      box = null
    }
    ta.addEventListener('keydown', (e) => {
      if (!box) return
      const items = [...box.children]
      const cur = items.findIndex((el) => el.classList.contains('on'))
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const next = (cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
        items.forEach((el, i) => el.classList.toggle('on', i === next))
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        items[Math.max(cur, 0)]?.click()
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        닫기()
      }
    })
    ta.addEventListener('input', async () => {
      const upto = ta.value.slice(0, ta.selectionStart)
      const m = upto.match(/@([\w.-]*)$/)
      if (!m) return 닫기()
      let list = []
      try {
        list = 혼자서
          ? await window.__pkGitlab.members(m[1])
          : await (await fetch(`${BASE}/members?q=${encodeURIComponent(m[1])}`)).json()
      } catch {
        return 닫기()
      }
      if (!Array.isArray(list) || !list.length) return 닫기()
      닫기()
      box = document.createElement('div')
      box.className = 'mention'
      box.innerHTML = list
        .slice(0, 8)
        .map((u, i) => `<div class="${i === 0 ? 'on' : ''}" data-u="${esc(u.username)}">${esc(u.name)} <span class="hint">@${esc(u.username)}</span></div>`)
        .join('')
      box.style.left = `${ta.offsetLeft}px`
      box.style.top = `${ta.offsetTop + ta.offsetHeight + 2}px`
      box.addEventListener('click', (e) => {
        const pick = e.target.closest('[data-u]')
        if (!pick) return
        const before = ta.value.slice(0, ta.selectionStart).replace(/@[\w.-]*$/, '')
        const after = ta.value.slice(ta.selectionStart)
        ta.value = `${before}@${pick.dataset.u} ${after}`
        ta.focus()
        닫기()
      })
      cmt.appendChild(box)
    })
    ta.addEventListener('blur', () => setTimeout(닫기, 150))
  }

  /** 스펙에 없는 자리를 찍었을 때(코멘트 모드). 찍은 위치를 지정 방식으로 저장해 나중에 다시 찾아가고 그 자리에 작성 창을 연다. */
  function 임의코멘트(el, at) {
    const L = window.__pkLocator
    // 장식 아이콘처럼 aria-hidden 안쪽을 찍었으면 그 바깥으로 나온다. 보이나()가 aria-hidden 안쪽을 안 보이는 것으로 쳐 초안이 목록에서 빠진다
    while (el && el.closest('[aria-hidden="true"]')) el = el.closest('[aria-hidden="true"]').parentElement
    // 화면 전체(body·root)를 찍은 건 실수일 가능성이 커서 무시한다
    if (!el || el === document.body || el === document.documentElement) return
    const locator = L.describe(el)
    const 열쇠 = `adhoc-${location.pathname}-${JSON.stringify(locator)}`
      .replace(/[^\w가-힣-]/g, '')
      .slice(0, 80)
    초안 = { id: 열쇠, name: L.labelFor(el), locator, adhoc: true, at: locator }
    rebuild()
    작성열기(targets.find((t) => t.element.id === 열쇠), at)
  }

  /** 드래그로 잡은 범위(코멘트 모드)에 작성 창을 연다 */
  function 영역코멘트(rect) {
    const L = window.__pkLocator
    const at = L.describeRegion(rect)
    const 열쇠 = `adhoc-${location.pathname}-영역-${JSON.stringify(at)}`
      .replace(/[^\w가-힣-]/g, '')
      .slice(0, 80)
    const 안쪽 = (at.el.name ?? at.el.text ?? at.el.css ?? '화면').slice(0, 20)
    초안 = { id: 열쇠, name: `${안쪽} 안 범위`, locator: at, adhoc: true, region: true, at }
    rebuild()
    작성열기(targets.find((t) => t.element.id === 열쇠), { clientX: rect.left, clientY: rect.bottom })
  }

  // 이슈 줄임말과 그 깃랩 프로젝트 주소. .env 의 ISSUE_LINKS(예: FE=https://gitlab.example.com/group/frontend,BE=…)에서 온다
  const 이슈링크 = 짝들(설정.links)
    .filter(([tag]) => /^\w+$/.test(tag))
    .map(([tag, url]) => ({ tag, url: url.replace(/\/+$/, '') }))
  const 맨주소 = (u) => u.replace(/^https?:\/\//, '')

  /** 커밋 메시지의 FE#123 · BE#12 를 깃랩 이슈 링크로 바꾼다 */
  const 링크걸기 = (text) =>
    이슈링크.reduce(
      (t, { tag, url }) =>
        t.replace(
          new RegExp(`\\b${tag}#(\\d+)`, 'gi'),
          (_, n) => `<a href="${esc(url)}/-/work_items/${n}" target="_blank" rel="noreferrer">${tag}#${n}</a>`,
        ),
      text,
    )

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  /* ---------------- 기획안 글 다듬기 ---------------- */

  const 못찾음 = '기획안에서 이 번호를 찾지 못했습니다' // proxy/kb.js 의 lookupKb 와 같은 문구
  const 맨글 = (s) => String(s ?? '').replace(/[\u200b\ufeff]/g, '').trim()

  // 주소는 링크로. 깃랩 이슈 주소는 FE#123 · BE#45 로 줄이고, 다른 주소는 앞부분만 보인다.
  // {서버아이피} 처럼 자리표시가 든 주소는 열 수 없으니 글자로 둔다.
  const 인라인 = (s) =>
    String(s ?? '')
      .split(/(https?:\/\/[^\s<>"'“”)\]]+)/)
      .map((part, i) => {
        if (i % 2 === 0 || part.includes('{')) return esc(part)
        const 이슈 = 이슈링크.find(({ url }) => 맨주소(part).startsWith(`${맨주소(url)}/-/`))
        const m = 이슈 && part.match(/\/-\/(?:work_items|issues)\/(\d+)/)
        const 글자 = m ? `${이슈.tag}#${m[1]}` : 맨주소(part).slice(0, 40)
        return `<a href="${esc(part)}" target="_blank" rel="noreferrer">${esc(글자)}</a>`
      })
      .join('')

  // 피그마 설명칸 표기를 읽기 좋게 바꾼다.
  // 줄 앞 ": " 와 "- " 는 불릿. 불릿 앞의 이름 줄은 불릿이 하나면 "이름 내용" 한 줄로, 여럿이면 소제목으로.
  // "짧은 이름 : 내용" 한 줄도 이름을 굵게.
  // 한 줄에 " : " 로 이어 붙은 불릿은 쪼개지 않는다. 따옴표 안 콜론·이름-값 표기와 구분이 안 된다. 추출 쪽에서 고칠 일
  const 불릿 = /^[:\-•]\s*/
  const 불릿인가 = (l) => l !== undefined && 불릿.test(l)
  function 글(text, 빼줄이름 = []) {
    // 피그마에서 Shift+Enter 로 넣은 줄바꿈은 \u2028 로 온다
    const 줄 = String(text ?? '').split(/\r?\n|[\u2028\u2029]/).map(맨글).filter((l) => l && l.replace(불릿, ''))
    const 이름들 = 빼줄이름.map(맨글).filter(Boolean)
    if (줄[0] && 이름들.includes(줄[0])) 줄.shift() // 첫 줄이 항목 이름을 다시 적은 것
    let html = ''
    for (let i = 0; i < 줄.length; i += 1) {
      const l = 줄[i]
      if (불릿인가(l)) {
        let 목록 = ''
        for (; 불릿인가(줄[i]); i += 1) 목록 += `<li>${인라인(줄[i].replace(불릿, ''))}</li>`
        i -= 1
        html += `<ul>${목록}</ul>`
      } else if (불릿인가(줄[i + 1]) && !불릿인가(줄[i + 2]) && l.length <= 30) {
        html += `<p class="kv"><b>${인라인(l)}</b>${인라인(줄[i + 1].replace(불릿, ''))}</p>`
        i += 1
      } else if (불릿인가(줄[i + 1])) {
        html += `<p class="sub">${인라인(l)}</p>`
      } else {
        const kv = l.match(/^(.{1,20}?)\s:\s(.+)$/)
        html += kv ? `<p class="kv"><b>${인라인(kv[1])}</b>${인라인(kv[2])}</p>` : `<p>${인라인(l)}</p>`
      }
    }
    return html
  }

  /* ---------------- 데모 확인 순서 ---------------- */
  // 갈래 화면정의서 폴더에 적어 둔 확인 순서(docs/화면정의서/{갈래}/확인순서.yaml). 없으면 탭이 안 뜬다.
  // 서버(공유 링크는 구울 때)가 골라 준다. develop 은 없다.
  let 가이드 = null
  let 가이드들 = [] // 합본(covers:)이면 덮는 건마다 하나. 머리 고르개로 바꾸고, 고른 건은 브라우저에 남긴다
  const 고른가이드키 = `pk.guide.pick.${window.__PK_PLAN?.slug ?? ''}`
  async function 가이드불러오기() {
    try {
      const 받은것 = 혼자서
        ? ((await (await fetch(정적('guides.json'))).json())[window.__PK_PLAN?.slug] ?? null)
        : await (await fetch(`${BASE}/guide`)).json()
      가이드들 = (받은것?.guides ?? [받은것]).map(가이드정리).filter(Boolean)
      const 고른것 = 읽기('localStorage', 고른가이드키)
      가이드 = 가이드들.find((g) => String(g.id) === 고른것) ?? 가이드들[0] ?? null
    } catch {
      가이드 = null
      가이드들 = []
    }
    document.documentElement.classList.toggle('__pk-guide', Boolean(가이드?.screens?.length))
    체크읽기()
    renderPanel(true)
  }

  // 화면별 묶음(screens)이 있는 것만 쓴다
  const 가이드정리 = (g) => (g?.screens ? g : null)

  // 단계를 확인했다는 체크. 보는 사람 브라우저에만 남는다
  let 체크 = new Set()
  // 합본은 원래 건과 같은 주소(origin)를 써서 체크가 섞이지 않게 항목 이름을 붙인다
  const 체크키 = () => `pk.guide.${window.__PK_PLAN?.covers ? `${window.__PK_PLAN.slug}.` : ''}${가이드?.id ?? ''}`
  function 체크읽기() {
    try {
      체크 = new Set(JSON.parse(읽기('localStorage', 체크키()) ?? '[]'))
    } catch {
      체크 = new Set()
    }
  }
  body.addEventListener('change', (e) => {
    if (e.target.matches?.('[data-gpick]')) {
      가이드 = 가이드들.find((g) => String(g.id) === e.target.value) ?? 가이드
      쓰기('localStorage', 고른가이드키, String(가이드.id))
      체크읽기()
      return void renderPanel(true)
    }
    const n = e.target.dataset?.step
    if (n === undefined) return
    if (e.target.checked) 체크.add(n)
    else 체크.delete(n)
    쓰기('localStorage', 체크키(), JSON.stringify([...체크]))
    renderPanel(true)
  })
  const 가이드펼침 = new Map() // 화면 묶음을 직접 접고 편 것. 없으면 펼쳐 둔다

  // 접고 편 칸(확인 순서 등)은 다시 그려도, [이동]으로 화면을 새로 열어도 그대로 둔다
  const 펼침키 = 'pk.details'
  let 펼침 = {}
  try {
    펼침 = JSON.parse(읽기('sessionStorage', 펼침키) ?? '{}')
  } catch {
    /* 깨진 값 */
  }
  body.addEventListener(
    'toggle', // 버블링하지 않아 캡처로 받는다
    (e) => {
      if (!e.target.dataset?.k) return
      펼침[e.target.dataset.k] = e.target.open
      쓰기('sessionStorage', 펼침키, JSON.stringify(펼침))
    },
    true,
  )

  const 가이드글 = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')

  // 확인 순서 탭: 진행 막대 → 시작 전에 → 화면별 묶음 → 단계마다 체크 · 번호 · 할 일 · 볼 것 → 데모로 확인할 수 없는 것
  // '지금 화면' 표시(주소로 묶음을 골라 테두리·자동 펼침, 그 묶음 [이동] 숨김)는 제대로 안 맞아 껐다. [이동]만 둔다
  function 가이드Html() {
    const g = 가이드
    if (!g?.screens?.length) return ''
    const 했나 = (s) => 체크.has(String(s.n))
    const 전체 = g.screens.flatMap((sc) => sc.steps)
    const 한것 = 전체.filter(했나).length
    const 목록 = (list) => (list?.length ? `<ul>${list.map((x) => `<li>${가이드글(줄글(x))}</li>`).join('')}</ul>` : '')
    const 고침 = 가이드고칠수있나()
    const 노트고침 = (k) => (고침 ? `<button class="fix" type="button" data-fixnote="${k}">고치기</button>` : '')
    const 묶음 = g.screens.map((sc, i) => {
      const 끝 = sc.steps.filter(했나).length
      const 열림 = 가이드펼침.get(String(i)) ?? true
      const 단계 = sc.steps
        .map(
          (s, j) => `<li class="step${했나(s) ? ' done' : ''}">
            <input type="checkbox" data-step="${esc(s.n)}"${했나(s) ? ' checked' : ''} aria-label="${esc(s.n)}단계 확인">
            <span class="sn">${esc(s.n)}</span><span class="do">${가이드글(s.do)}${
              고침 ? `<button class="fix" type="button" data-fixstep="${i}.${j}">고치기</button>` : ''
            }</span>${목록(s.see)}</li>`,
        )
        .join('')
      return `<details data-g="${i}"${열림 ? ' open' : ''}><summary>${esc(sc.name)}${
        sc.href ? `<a href="${esc(sc.href)}">이동${아이콘('이동', 11)}</a>` : ''
      }<span class="cnt${끝 === sc.steps.length ? ' all' : ''}">${끝}/${sc.steps.length}</span></summary><ol class="steps">${단계}</ol></details>`
    })
    return `<section class="guide">
      <div class="gtitle">${
        가이드들.length > 1
          ? `<select class="gpick" data-gpick aria-label="기획 건">${가이드들
              .map((x) => `<option value="${esc(x.id)}"${x === g ? ' selected' : ''}>${esc(x.id)} ${esc(x.title)}</option>`)
              .join('')}</select>`
          : `${esc(g.id)} ${esc(g.title)}`
      }<span class="cnt">확인 ${한것}/${전체.length}</span>${
        한것 ? '<button class="greset" type="button" data-greset>체크 모두 풀기</button>' : ''
      }</div>
      <div class="bar"><i style="width:${전체.length ? Math.round((한것 / 전체.length) * 100) : 0}%"></i></div>
      ${g.before?.length ? `<div class="note"><b>시작 전에${노트고침('before')}</b>${목록(g.before)}</div>` : ''}
      ${묶음.join('')}
      ${g.cannot?.length ? `<div class="note"><b>데모로는 확인할 수 없는 것${노트고침('cannot')}</b>${목록(g.cannot)}</div>` : ''}
    </section>`
  }

  // 패널 맨 위 개요. 이 화면에 걸린 기획안 화면마다 "메뉴 > 화면", 목적, 피그마 링크, 추출일을 한 번만 적는다.
  // 목적이 화면 이름을 되풀이하거나 20자 미만 꼬리표면 뺀다. 추출된 목적의 품질이 고르지 않아서
  function 개요Html(list = targets) {
    const 화면들 = new Map()
    for (const t of list) {
      const kb = t.element.kbItem
      if (kb && !kb.missing && !화면들.has(kb.pageId)) 화면들.set(kb.pageId, kb)
    }
    if (!화면들.size) return ''
    const 칸 = [...화면들.values()].map((kb) => {
      const 목적 = 맨글(kb.purpose)
      const 쓸만 = 목적.length >= 20 && 목적 !== 맨글(kb.page)
      const 덧 = [
        kb.figmaUrl && `<a href="${esc(kb.figmaUrl)}" target="_blank" rel="noreferrer">피그마에서 보기${아이콘('바깥', 11)}</a>`,
        kb.extractedAt && `${esc(kb.extractedAt)} 추출`,
      ]
        .filter(Boolean)
        .join(' · ')
      return `<div class="ovp"><div class="ovh">${esc(kb.menu)} &gt; ${esc(kb.page)}</div>${쓸만 ? `<div class="desc">${글(목적)}</div>` : ''}${덧 ? `<p class="ovm">${덧}</p>` : ''}</div>`
    })
    return `<section class="ov">${칸.join('')}</section>`
  }

  // 기획 건 스펙의 머리. 피그마 설명칸처럼 맨 위에 페이지 설명(무슨 화면인지, 화면 공통 규칙 = intro)만 둔다
  function 건머리Html(spec) {
    const 고침 = 고칠수있나(spec) ? `<button class="fix" type="button" data-fixhead="${esc(spec._file)}">고치기</button>` : ''
    return `<section class="plan"><div class="ovh">${esc(spec.title ?? spec.screen ?? '')}${고침}</div>
      ${spec.intro ? `<div class="desc">${글(spec.intro)}</div>` : ''}</section>`
  }

  // 기획 건의 개정 이력(개발팀에 넘긴 날부터의 결정.md 표)과 기준(이 데모 갈래가 바탕으로 삼은 develop 커밋). 최근 것부터, 접어 둔다
  // 아직 넘기지 않은 건은 이력이 없어 기준만 보인다
  // 뒤집힌 결정은 결정.md 에 ~~옛 줄~~ → 날짜 대체 로 남아 있어 취소선으로 보인다
  function 개정Html() {
    const p = 건가지()
    if (!p) return ''
    const 이력 = [...(p.history ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    if (!이력.length && !p.base) return ''
    const 머리 = [
      이력.length && '개정 이력',
      이력[0] && `마지막 ${esc(이력[0].date)}`,
      p.base && `기준 develop ${esc(p.base.date)} (${esc(p.base.sha)})`,
    ].filter(Boolean)
    return `<details class="rev" data-k="rev-${esc(p.slug)}"><summary>${머리.join(' · ')}</summary>${
      이력.length ? `<table>${이력.map((h) => `<tr><td>${esc(h.date)}</td><td>${가이드글(h.text).replace(/~~(.+?)~~/g, '<s>$1</s>')}</td></tr>`).join('')}</table>` : ''
    }</details>`
  }

  // 화면 요소에 붙지 않는 참고 규칙. elements 없이 intro 만 적은 스펙. 개정 이력처럼 접어 두고 '바뀐 곳'으로 세지 않는다
  // menus: { 주소 앞부분: 글 } 를 적으면 intro(공통) 아래에 지금 보는 메뉴 몫만 붙인다. 이 메뉴 몫이 없으면 칸째 뺀다
  function 참고뿐(s) {
    return Boolean(s.intro) && !s.elements?.length
  }
  function 공통Html() {
    const here = location.pathname
    // 공유 링크는 주소 앞에 배포 폴더가 붙는다. fetchSpecs 처럼 떼고도 맞춰 본다
    const 메뉴맞나 = (key) =>
      [here, 혼자서 && (here.slice(here.indexOf('/', 1)) || here)].some((p) => p && 경로맞나(`${key.replace(/\/+$/, '')}/**`, p))
    return specs
      .filter(참고뿐)
      .map((s) => {
        const 몫 = Object.entries(s.menus ?? {}).filter(([key]) => 메뉴맞나(key)).map(([, text]) => text)
        if (s.menus && !몫.length) return ''
        return `<details class="rev" data-k="intro-${esc(s.route)}"><summary>${esc(s.title ?? '')}</summary><div class="desc">${글([s.intro, ...몫].join('\n'))}</div></details>`
      })
      .join('')
  }

  // 기획 건이 손대지 않은 화면. 이 건이 손댄 화면을 주소별로 묶어 링크로 보인다. 주소에 * 가 든 화면(수정 화면 등)은 목록에서 하나 골라 들어가야 해서 링크 없이
  function 손댄화면Html() {
    const 건 = 건가지()
    const 줄 = (손댄화면 ?? []).map((g) => {
      const 이름 = esc(g.screen ?? g.route)
      const 글 = g.route.includes('*') ? 이름 : `<a href="${esc(g.route)}">${이름}</a>`
      return `<li>${글}${g.views.length ? `<small>${g.views.map(esc).join(' · ')}</small>` : ''}</li>`
    })
    // 건 이름 끝 글자에 따라 은/는이 갈려 '에서'로 잇는다
    return `<section class="touched"><p><b>${esc(건.title ?? 건.slug)}</b>에서 이 화면은 바뀌지 않습니다.${
      손댄화면 ? ` 바뀌는 화면은 아래 ${손댄화면.length}곳입니다.` : ''
    }</p>${줄.length ? `<ul>${줄.join('')}</ul>` : ''}</section>`
  }

  // 이 주소에서 서랍·창을 열어야 보이는 기획 건 화면(스펙의 view·open). 지금 화면만 보이니 어디를 열면 더 있는지 알린다
  function 밖Html(list, 위에있음) {
    const 줄 = list.map(
      (s) =>
        `<li><b>${esc(s.view ?? s.screen ?? '')}</b> · 바뀌는 곳 ${(s.elements ?? []).length}개${s.open ? ` · ${인라인(s.open)}` : ''}</li>`,
    )
    return `<div class="elsewhere">${위에있음 ? '이 화면 말고도 바뀌는 곳이 있습니다' : '바뀌는 곳은 아래 화면을 열어야 보입니다'}<ul>${줄.join('')}</ul></div>`
  }

  /* ---------------- 선택 테두리 따라가기 ---------------- */
  // 항목이 화면에서 차지하는 자리. 파일 선택칸처럼 눈에 안 보이게 숨긴 요소는 크기가 0 이라 눈에 보이는 가장 가까운 부모 자리로.
  // 범위만 사각형을 직접 잰다. 찍은 요소(at)도 목록을 만들 때·500ms 타이머가 찾아 둔 t.el 을 쓴다 - 프레임마다 다시 찾으면 무겁다
  function 자리(t) {
    if (t.element.region) return window.__pkLocator.rectOf(t.element.at)
    let box = t.el
    let r = box?.getBoundingClientRect()
    while (r && r.width === 0 && r.height === 0 && box.parentElement && box !== document.body) {
      box = box.parentElement
      r = box.getBoundingClientRect()
    }
    return r && r.width >= 1 ? r : null
  }
  // 주기적으로 위치를 다시 잰다. 스크롤·모달·창크기·애니메이션을 각각
  // 이벤트로 처리하지 않고 한 번에 해결하는 대신 CPU 를 조금 쓴다. 느려지면 그때 IntersectionObserver 로.
  function position() {
    const t = (open || 코멘트모드) && 선택 ? targets.find((x) => x.element.id === 선택) : null
    const r = t && 자리(t)
    if (!r) mark.style.display = 'none'
    else {
      mark.className = t.element.region ? 'region' : ''
      // 번호 테두리(spot)와 같은 자리·같은 모서리로 겹쳐 그린다. 어긋나 두 겹으로 보이지 않게
      const p = t.element.region ? 2 : 4
      Object.assign(mark.style, { display: 'block', left: `${r.left - p}px`, top: `${r.top - p}px`, width: `${r.width + p * 2}px`, height: `${r.height + p * 2}px` })
    }
    핀()
  }
  // 패널을 열지 않아도 화면에 남는 표시. 기획 건 항목마다 테두리와 패널과 같은 번호 핀을, 미해결 코멘트가 있는 자리에 말풍선을 붙인다.
  // 피그마 기획안이 화면의 번호와 설명 번호를 맞추듯, 어디를 더하고 고치는지 화면만 보고도 찾게. 핀·말풍선을 누르면 패널의 그 항목으로.
  // 테두리는 요소에서 4px 떨어져 두르고 핀은 그 바깥 왼쪽 위 모서리에 붙여 요소를 가리지 않는다.
  // develop 기획안 번호는 패널에서 그 항목들이 펼쳐져 있을 때만 회색 핀으로
  const pins = $('pins')
  // 스크롤로 가려진 요소의 핀·테두리는 숨긴다. 안쪽 스크롤 상자 밖으로 나간 줄의 핀이 화면 맨 위에 붙어 남지 않게.
  // 요소를 가두는 상자(overflow 가 visible 이 아닌 조상)는 목록을 만들 때·500ms 타이머가 찾아 두고 여기서는 위치만 견준다
  function 가려짐(t, r) {
    if (r.bottom <= 0 || r.top >= innerHeight) return true
    return (t.가둠 ?? []).some((p) => {
      const c = p.getBoundingClientRect()
      return r.bottom <= c.top || r.top >= c.bottom || r.right <= c.left || r.left >= c.right
    })
  }
  function 핀() {
    const 보이는 = targets.filter((t) => t.vis && !t.element.region)
    // 코멘트 모드 동안은 기획안 번호·테두리를 감춘다. 코멘트 달 자리를 고를 때 번호가 화면을 가리지 않게. 말풍선과 담은 코멘트 번호만 남는다
    const 건 = 코멘트모드 ? [] : 보이는.filter((t) => t.spec.plans)
    const base = body.querySelector('details.base')
    const 기존보임 = !코멘트모드 && open && (탭 === 'spec' || $('guideTab').hidden) && (!base || base.open)
    const 기존 = 기존보임 ? 보이는.filter((t) => !t.spec.plans && t.element.kbItem && !t.element.kbItem.missing && t.el && !큼(t.el)) : []
    const 말풍선 = 보이는.filter((t) => unresolvedOf(t.element) > 0)
    const 담은 = 담음.flatMap((x, n) => (x.route === location.pathname ? [['q', x.t, n + 1]] : []))
    const 필요 = [...건.map((t) => ['spot', t]), ...기존.map((t) => ['base', t]), ...건.map((t) => ['pin', t]), ...말풍선.map((t) => ['cm', t]), ...담은]
    while (pins.children.length > 필요.length) pins.lastChild.remove()
    필요.forEach(([종류, t, 번], i) => {
      const d = pins.children[i] ?? pins.appendChild(document.createElement('div'))
      const r = 자리(t)
      if (!r || 가려짐(t, r)) {
        d.style.display = 'none'
        return
      }
      d.dataset.id = t.element.id
      const 색 = 변경표[t.element.change] ?? ''
      // 프레임마다 돈다. 내용이 바뀔 때만 다시 넣는다
      const 안 = 종류 === 'spot' ? '' : 종류 === 'q' ? String(번) : 종류 === 'cm' ? `${아이콘('말풍선', 11)}${unresolvedOf(t.element) > 9 ? '9+' : unresolvedOf(t.element)}` : 라벨Html(t.element)
      if (d.dataset.in !== 안) {
        d.dataset.in = 안
        d.innerHTML = 안
      }
      if (종류 === 'spot') {
        d.className = `spot ${색}`
        Object.assign(d.style, { display: 'block', left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` })
      } else if (종류 === 'cm') {
        d.className = 'cm'
        Object.assign(d.style, { display: 'block', left: `${r.right + 2}px`, top: `${r.top - 2}px`, width: '', height: '' })
      } else if (종류 === 'q') {
        // 왼쪽 아래 바깥 모서리. 번호 핀(왼쪽 위)·말풍선(오른쪽 위)과 겹치지 않게
        d.className = 'q'
        Object.assign(d.style, { display: 'block', left: `${Math.max(r.left - 2, 24)}px`, top: `${Math.min(r.bottom + 2, innerHeight - 20)}px`, width: '', height: '' })
      } else {
        d.className = `pin${종류 === 'base' ? ' base' : ` ${색}`}${open && t.element.id === 선택 ? ' on' : ''}`
        // 핀의 오른쪽 아래 끝이 테두리 모서리에 닿는다. 화면 가장자리면 안쪽으로
        Object.assign(d.style, { display: 'block', left: `${Math.max(r.left - 2, 24)}px`, top: `${Math.max(r.top - 2, 20)}px`, width: '', height: '' })
      }
    })
  }
  pins.addEventListener('click', (e) => {
    const id = e.target.closest('[data-id]')?.dataset.id
    if (!id) return
    // 코멘트 모드에서는 핀도 코멘트를 달 자리다. 패널을 열지 않고 그 항목에 작성 창을 연다
    if (코멘트모드) return 작성열기(targets.find((x) => x.element.id === id), e)
    if (!open) setOpen(true)
    select(id, 'screen')
  })
  ;(function frame() {
    position()
    requestAnimationFrame(frame)
  })()
  // requestAnimationFrame 은 창이 가려지거나 최소화되면 멈춘다. 타이머로 한 겹 더 받친다.
  setInterval(position, 250)

  /* ---------------- 열기 · 닫기 ---------------- */

  const 열림키 = 'pk.panel.open' // 목업을 바꾸면 화면을 새로 고치므로, 열어 둔 상태는 기억한다
  function setOpen(next) {
    if (고치는중 && !next) return 알림('고치던 칸을 저장하거나 취소해 주세요')
    open = next
    document.documentElement.classList.toggle('__pk-spec-open', open)
    panel.classList.toggle('open', open)
    $('fabs').classList.toggle('open', open)
    cbar.classList.toggle('push', open)
    tray.classList.toggle('push', open)
    쓰기('sessionStorage', 열림키, String(open))
    renderPanel(true)
    position()
  }
  fab.addEventListener('click', () => setOpen(!open))

  /* ---------------- 코멘트 모드 ---------------- */
  // 켜면 커서가 십자가 되고 위 가운데 띠가 뜬다. 화면 요소를 누르거나 범위를 끌면 그 자리에 작성 창이 열린다.
  // 패널은 열지도 닫지도 않는다. 끄기 전까지 계속 달 수 있다 (Esc 또는 버튼)
  const cfab = $('cfab')
  function setComment(next) {
    코멘트모드 = next
    document.documentElement.classList.toggle('__pk-comment', next)
    cfab.classList.toggle('on', next)
    cfab.innerHTML = next ? '코멘트 모드 끝내기' : `${아이콘('말풍선')}코멘트 달기`
    cbar.classList.toggle('on', next)
    if (!next) {
      작성닫기()
      hover.style.display = 'none'
      sel.style.display = 'none'
      드래그 = null
    }
    position()
  }
  cfab.addEventListener('click', () => setComment(!코멘트모드))

  let 작성중 = null // 작성 창이 열린 항목 (targets 의 한 줄)
  let 작성위치 = null // 찍은 자리(clientX·clientY). 답글 모드로 바꿔 다시 그릴 때 같은 자리에 둔다
  let 답글대상 = null // 이미 달린 코멘트에 답글로 쓸 때 그 이슈 번호. null 이면 새 이슈
  const 캡처키 = 'pk.shot' // 화면 캡처 첨부를 끈 사람은 기억한다
  const 캡처켬 = () => 읽기('localStorage', 캡처키) !== '0'
  // 작성 창에 쓰던 글이 있으면 다른 자리를 열지 않는다. 실수로 글을 날리지 않게 그 창으로 돌려보낸다
  const 쓰던글 = () => Boolean(작성중 && composer.querySelector('textarea')?.value.trim())
  function 쓰던글지키기() {
    if (!쓰던글()) return false
    composer.querySelector('textarea').focus()
    알림('쓰던 코멘트가 있습니다. 등록하거나 취소한 뒤 다른 곳을 고르세요')
    return true
  }
  /** 찍은 자리(at = clientX·clientY) 옆에 코멘트 작성 창을 연다. 답글 = 그 이슈에 답글로 쓸 때 이슈 번호 */
  function 작성열기(t, at, 답글 = null) {
    if (!t) return
    // 같은 자리에 쓰던 글이 있으면 글을 그대로 둔다. 답글이면 쓰던 글을 들고 답글 모드로만 바꾼다
    if (쓰던글() && 작성중.element.id === t.element.id) {
      const ta = composer.querySelector('textarea')
      if (답글 === null) return ta.focus()
      답글대상 = 답글
      return 작성그리기(ta.value)
    }
    if (쓰던글지키기()) return
    // 다른 자리에 열려 있던 창은 닫는다. 등록 안 한 초안이 목록에 남지 않게. 같은 자리를 다시 찍은 건 그대로 이어 쓴다
    if (작성중 && 작성중.element.id !== t.element.id) {
      작성닫기()
      t = targets.find((x) => x.element.id === t.element.id) ?? t // 닫으며 목록을 다시 만들었으면 새 줄로
    }
    작성중 = t
    작성위치 = at
    답글대상 = 답글
    선택 = t.element.id
    renderPanel(true)
    작성그리기()
  }
  /**
   * 작성 창 내용. 이 자리에 이미 달린 코멘트(남이 단 것, 해결된 것까지)를 먼저 보여 주고 그 아래 새 글 칸을 둔다.
   * 여러 사람이 같은 데서 같은 걸 궁금해하면 이슈가 겹겹이 쌓이므로, 같은 궁금증이면 답글로 가게 한다.
   */
  // 코멘트를 다는 자리 이름. 작성 창 머리와 담아 둔 목록이 같이 쓴다
  const 자리이름 = (t) =>
    t.element.adhoc
      ? t.element.region ? '드래그로 잡은 범위' : `찍은 요소 · ${t.element.name}`
      : `${labelOf(t.element) === '+' ? '' : `[${labelOf(t.element)}] `}${String(t.element.name ?? t.element.kbItem?.name ?? '').replace(번호표, '')}`
  function 작성그리기(초고 = '') {
    const t = 작성중
    const 이메뉴 = 메뉴of(t.spec)
    const 이름 = 자리이름(t)
    const 기존 = threadsBySpec.get(t.element.id) ?? []
    const 미해결 = 기존.filter((x) => !x.resolved).length
    const 닫힌 = 기존.filter((x) => x.resolved)
    const 답글 = 답글대상 ? 기존.find((x) => x.id === 답글대상) ?? { id: 답글대상 } : null
    // 기존 코멘트 한 줄: 쓴 사람 · 첫 줄 · 답글 수. 누르면 그 코멘트에 답글로(고른 줄은 글 전체가 보인다)
    const 줄 = (x) =>
      `<button class="row${x.id === 답글대상 ? ' on' : ''}" type="button" data-did="${esc(x.id)}"><span class="who">${esc(x.notes[0].author)}</span><span class="txt">${esc(x.notes[0].body)}</span>${
        x.notes.length > 1 ? `<span class="tags">답글 ${x.notes.length - 1}</span>` : ''
      }</button>`
    composer.innerHTML = commentsOff
      ? `<div class="cmt"><div class="hd">${esc(이름)}</div><p class="hint">${esc(commentsOff)}</p>
          <div class="acts">${로그인필요 ? '<button class="gl-login" type="button">깃랩 계정으로 로그인</button>' : ''}<button class="ghost cancel" type="button">닫기</button></div></div>`
      : `<div class="cmt"><div class="hd">${esc(이름)}</div>
          ${기존.length ? `<div class="had">이 자리에 코멘트 ${기존.length}건${미해결 ? ` · 미해결 ${미해결}` : ' · 모두 해결됨'}<div class="hint">같은 내용이면 새로 쓰지 말고 그 줄을 눌러 답글로 이어 주세요</div></div>` : ''}
          ${기존.length ? `<div class="list">${기존.filter((x) => !x.resolved).map(줄).join('')}${
            닫힌.length ? `<details${닫힌.some((x) => x.id === 답글대상) ? ' open' : ''}><summary>해결된 코멘트 ${닫힌.length}건</summary>${닫힌.map(줄).join('')}</details>` : ''
          }</div>` : ''}
          <div class="mode">${답글 ? `${답글.url ? `<a href="${esc(답글.url)}" target="_blank" rel="noreferrer">${호스트} #${esc(답글.id)}${아이콘('바깥', 11)}</a>` : `${호스트} #${esc(답글.id)}`}에 답글로 올립니다 <button class="ghost new" type="button">새 코멘트로 쓰기</button>` : ''}</div>
          <textarea placeholder="${답글대상 ? '답글을 입력하세요.' : '코멘트를 입력하세요.'} @를 치면 멤버 목록이 뜹니다.">${esc(초고)}</textarea>
          <label class="opt"><input type="checkbox" class="shot"${캡처켬() ? ' checked' : ''}> 이 자리 화면 캡처도 함께 올리기</label>
          <div class="acts"><button class="keep" type="button" title="오른쪽 아래 목록에 쌓아 두고 나중에 한 번에 올립니다">담기</button><button class="ghost send" type="button">바로 등록</button><button class="ghost cancel" type="button">취소</button><span class="hint">${
            답글대상 ? `${호스트} #${esc(답글대상)}에 답글로` : `${호스트} 새 이슈 · 메뉴::${esc(이메뉴)}`
          }</span></div>
          <p class="err"></p></div>`
    composer.classList.add('on')
    // 누른 자리 아래에. 화면 밖이나 패널 밑으로 나가면 안쪽으로 당긴다
    const at = 작성위치
    const W = 320
    const H = composer.offsetHeight || 160
    const left = Math.max(8, Math.min(at.clientX + 8, innerWidth - (open ? PANEL_W : 0) - 8 - W))
    const 아래 = at.clientY + 12 + H > innerHeight - 8 ? at.clientY - H - 12 : at.clientY + 12
    const top = Math.max(8, Math.min(아래, innerHeight - H - 8)) // 어떤 경우에도 화면 안에
    Object.assign(composer.style, { left: `${left}px`, top: `${top}px` })
    const ta = composer.querySelector('textarea')
    if (ta) {
      멘션달기(ta, composer.querySelector('.cmt'))
      ta.focus()
    }
    position()
  }
  /**
   * 찍은 자리 둘레를 PNG data URL 로 떠낸다. 화면 요소를 그림으로 다시 그리는 방식(modern-screenshot)이라 권한을 묻지 않는다.
   * 그래서 화면 공유를 막아 둔 앱 안 내장 브라우저와 http 공유 링크에서도 된다. 도구는 처음 캡처할 때만 불러온다.
   * 오버레이는 body 밖(html 바로 아래)에 있어 그림에 안 들어가므로, 찍은 요소에는 파란 테두리를 직접 그려 넣는다.
   * 매번 body 전체를 그린 뒤 자른다. 화면이 커서 느리면 찍은 자리를 품는 조상만 그리게 바꾼다.
   * 문서 전체가 스크롤된 화면이면 고정(fixed) 창이 그림 맨 위에 그려져 어긋난다. 지금 프론트는 안쪽만 스크롤해서 두었다. 생기면 그 창을 따로 그린다
   */
  async function 화면캡처(t) {
    const { domToCanvas } = await import(`${BASE}/capture.js`)
    const 보임 = { width: innerWidth - (open ? PANEL_W : 0), height: innerHeight }
    const r = 자리(t)
    const 여백 = 160
    let [x0, y0, x1, y1] = [0, 0, 보임.width, 보임.height]
    if (r) {
      ;[x0, y0] = [Math.max(0, r.left - 여백), Math.max(0, r.top - 여백)]
      ;[x1, y1] = [Math.min(보임.width, r.right + 여백), Math.min(보임.height, r.bottom + 여백)]
      if (x1 - x0 < 40 || y1 - y0 < 40) [x0, y0, x1, y1] = [0, 0, 보임.width, 보임.height] // 요소가 화면 밖이면 보이는 화면 전체
    }
    const b = document.body.getBoundingClientRect()
    const k = Math.min(2, devicePixelRatio || 1)
    const 판 = await domToCanvas(document.body, {
      scale: k,
      width: Math.max(b.width, innerWidth),
      height: Math.max(b.height, innerHeight),
      backgroundColor: '#fff',
      // 도구가 맨 바깥(body)의 여백을 지우면 브라우저 기본 여백 8px 이 되살아나 그림이 밀린다
      style: { margin: '0' },
      // CSS 변수(Tailwind 4 는 수백 개)는 빼고 표준 속성만 베낀다. 값은 이미 풀려 있어 그림은 같고 세 배쯤 빠르다
      includeStyleProperties: [...getComputedStyle(document.documentElement)].filter((n) => !n.startsWith('--')),
      timeout: 10000,
      features: { restoreScrollPosition: true }, // 안쪽 스크롤 상자도 지금 내려 둔 위치 그대로
    })
    const 줄임 = Math.min(1, 1600 / ((x1 - x0) * k), 1600 / ((y1 - y0) * k)) // 너무 큰 그림은 줄인다
    const s = k * 줄임
    const c = document.createElement('canvas')
    c.width = Math.round((x1 - x0) * s)
    c.height = Math.round((y1 - y0) * s)
    const g = c.getContext('2d')
    g.drawImage(판, (x0 - b.left) * k, (y0 - b.top) * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, c.width, c.height)
    if (r) {
      g.strokeStyle = '#3182f6'
      g.lineWidth = 2 * s
      g.strokeRect((r.left - x0 - 3) * s, (r.top - y0 - 3) * s, (r.width + 6) * s, (r.height + 6) * s)
    }
    const url = c.toDataURL('image/png')
    // 크기가 0 이거나 너무 큰 캔버스는 "data:," 를 돌려준다. 그런 건 보내지 않고 실패로 친다
    if (!url.startsWith('data:image/png;base64,') || url.length < 200) throw new Error(`빈 캡처 (${c.width}x${c.height})`)
    // 서버는 본문 6MB·첨부 4MB 까지 받는다. 넘으면 글까지 못 올리니 캡처만 빼도록 실패로 친다
    if (url.length > 5e6) throw new Error(`캡처가 너무 큽니다 (${c.width}x${c.height})`)
    return url
  }
  /** 작성 창을 닫는다. 남김 = 등록을 마쳐 초안을 두는 경우 (코멘트를 다시 읽으며 진짜 항목이 된다) */
  function 작성닫기(남김 = false) {
    if (!작성중) return
    const t = 작성중
    작성중 = null
    composer.classList.remove('on')
    composer.innerHTML = ''
    // 등록하지 않은 '기획안에 없는 자리' 초안은 지운다
    if (!남김 && 초안 && t.element.id === 초안.id) {
      초안 = null
      rebuild()
    }
  }
  composer.addEventListener('click', async (e) => {
    const t = 작성중
    if (!t) return
    if (e.target.closest('.cancel')) return 작성닫기()
    if (e.target.closest('.gl-login')) return window.__pkGitlab.login()
    const 초고 = composer.querySelector('textarea')?.value ?? ''
    // 이미 달린 코멘트에 답글로 ↔ 새 코멘트로. 쓰던 글은 그대로 가져간다
    const 줄 = e.target.closest('.row')
    if (줄) {
      답글대상 = 줄.dataset.did
      return 작성그리기(초고)
    }
    if (e.target.closest('.new')) {
      답글대상 = null
      return 작성그리기(초고)
    }
    const 담기버튼 = e.target.closest('.keep')
    const btn = e.target.closest('.send')
    const text = 초고.trim()
    // [바로 등록]이 도는 동안은 [담기]도 막는다. 같은 글이 바로 한 번, 담은 목록에서 또 한 번 올라가지 않게
    const 둘 = composer.querySelectorAll('.keep, .send')
    if (!(담기버튼 || btn) || !text || [...둘].some((b) => b.disabled)) return
    const 캡처할까 = Boolean(composer.querySelector('.shot')?.checked)
    쓰기('localStorage', 캡처키, 캡처할까 ? '1' : '0')
    // 보낼 글은 캡처를 기다리기 전에 만든다. 기다리는 사이 화면 주소가 바뀌어도 찍은 화면으로 올라가게
    const 글내용 = 답글대상 ? { iid: 답글대상, body: text } : 새코멘트(t, text)
    if (담기버튼) return 담기(t, 글내용, 캡처할까)
    둘.forEach((b) => (b.disabled = true))
    try {
      let image = null
      let 캡처실패 = false
      if (캡처할까) {
        btn.textContent = '화면 캡처 중…'
        try {
          image = await 화면캡처(t)
        } catch (err) {
          // 캡처가 안 돼도 코멘트는 올린다. 글이 캡처보다 먼저다
          console.warn('[기획 도구] 화면 캡처 실패', err)
          캡처실패 = true
        }
      }
      btn.textContent = '등록 중…'
      const 결과 = await postComment({ ...글내용, image })
      // 초안은 지우지 않는다. 코멘트를 다시 읽으면서 진짜 항목이 되고 화면에 말풍선이 붙는다.
      // 기다리는 사이 창을 닫았거나 다른 자리에 새로 열었으면 그 창은 건드리지 않는다
      if (작성중 === t) 작성닫기(true)
      if (캡처실패 || 결과?.captureDropped) 알림('코멘트는 올렸지만 화면 캡처는 붙이지 못했습니다')
    } catch (err) {
      // 이슈는 생겼는데 권한이 낮아 라벨만 떨어졌다. 창을 두면 같은 글을 또 올리게 되니 닫고 알림으로만
      if (err.created) {
        if (작성중 === t) 작성닫기()
        return 알림(err.message)
      }
      // 창이 이미 닫혔거나 다른 자리 창이면 그 창은 두고 알림으로만 알린다. 안 그러면 글이 안 올라간 걸 모른다
      if (작성중 !== t) return 알림(`코멘트를 올리지 못했습니다 (${String(err.message).slice(0, 80)})`)
      const box = composer.querySelector('.err')
      if (box) box.textContent = String(err.message).slice(0, 160)
      둘.forEach((b) => (b.disabled = false))
      btn.textContent = '바로 등록'
    }
  })

  /* ---------------- 담아 둔 코멘트 ---------------- */
  // 내장 브라우저에서 코멘트 여러 개를 남길 때처럼. 찍고 쓰고 [담기]를 누르면 오른쪽 아래 목록에 쌓이고 화면에는 그 번호가 붙는다.
  // [모두 등록]을 누르면 한 건씩 깃랩에 올린다. 화면 캡처는 담을 때 떠 둔다. 올릴 때는 화면이 이미 바뀌었을 수 있어서다
  let 진행 = '' // 올리는 중이면 '2/5'. 그동안은 빼기를 막는다
  // 목록은 탭 저장소에도 둔다(기획 건마다 따로). 깃랩 다시 로그인·목업 바꾸기처럼 페이지를 새로 고쳐도 남게
  // 화면 캡처(건당 수백 KB~수 MB)는 저장소 한도를 채워 로그인 토큰까지 못 적게 할 수 있어 뺀다. 새로 고친 뒤 올린 건은 캡처 없이 간다. 아쉬우면 IndexedDB 로
  const 담음키 = `pk.queue.${window.__PK_PLAN?.slug ?? ''}`
  try {
    담음 = JSON.parse(읽기('sessionStorage', 담음키) ?? '[]').map(({ element, ...x }) => ({ ...x, t: { element, el: null, 가둠: [] }, 캡처: Promise.resolve(null) }))
  } catch {
    담음 = []
  }
  function 담기(t, 글, 캡처할까) {
    const 캡처 = 캡처할까
      ? 화면캡처(t).catch((err) => {
          console.warn('[기획 도구] 화면 캡처 실패', err)
          return null
        })
      : Promise.resolve(null)
    담음.push({ t, route: location.pathname, 글, 캡처, 캡처할까, 이름: `${자리이름(t)}${글.iid ? ` · #${글.iid} 답글` : ''}`, 오류: '' })
    작성닫기() // 찍은 자리 초안은 지워도 된다. 담은 쪽이 그 자리(t)를 들고 있다
    선택 = null
    목록그리기()
  }
  /** 오른쪽 아래 목록을 다시 그린다. 담음이 바뀔 때마다 부르므로 탭 저장소에 적는 것도 여기서 */
  function 목록그리기() {
    쓰기('sessionStorage', 담음키, JSON.stringify(담음.map(({ t, route, 글, 캡처할까, 이름, 오류 }) => ({ element: t.element, route, 글, 캡처할까, 이름, 오류 }))))
    tray.classList.toggle('on', 담음.length > 0)
    tray.innerHTML = 담음.length
      ? `<div class="cmt"><div class="hd">담아 둔 코멘트 ${담음.length}건</div><ol>${담음
          .map(
            (x, i) =>
              `<li><span class="q">${i + 1}</span><div class="what"><div class="name">${esc(x.이름)}</div><div class="txt">${esc(x.글.body)}</div>${
                x.오류 ? `<div class="err">${esc(x.오류)}</div>` : ''
              }</div><button class="ghost del" type="button" data-i="${i}">빼기</button></li>`,
          )
          .join('')}</ol><div class="acts"><button class="all" type="button">${진행 ? `등록 중 ${진행}` : `모두 등록`}</button><span class="hint">한 건씩 깃랩 이슈로 올립니다</span></div></div>`
      : ''
  }
  tray.addEventListener('click', async (e) => {
    if (진행) return
    const 빼기 = e.target.closest('.del')
    if (빼기) {
      담음.splice(Number(빼기.dataset.i), 1)
      return 목록그리기()
    }
    if (!e.target.closest('.all')) return
    const 차례 = [...담음]
    let 캡처빠짐 = 0
    let 라벨빠짐 = 0
    for (const [i, x] of 차례.entries()) {
      진행 = `${i + 1}/${차례.length}`
      목록그리기()
      try {
        const image = await x.캡처
        const 결과 = await postComment({ ...x.글, image }, '', false)
        if ((x.캡처할까 && !image) || 결과?.captureDropped) 캡처빠짐 += 1
        담음 = 담음.filter((y) => y !== x)
      } catch (err) {
        // 이슈는 생겼는데 권한이 낮아 라벨만 떨어진 것. 글은 깃랩에 들어갔고 다시 올리면 겹치니 목록에서 뺀다
        if (err.created) {
          라벨빠짐 += 1
          담음 = 담음.filter((y) => y !== x)
        } else x.오류 = `올리지 못했습니다 (${String(err.message).slice(0, 80)})`
      }
    }
    await fetchComments()
    진행 = '' // 다 읽은 뒤에 푼다. 그 전에 풀면 옛 번호가 그려진 목록에서 빼기가 엉뚱한 줄을 지운다
    목록그리기()
    const 실패 = 차례.filter((x) => 담음.includes(x)).length
    const 올림 = 차례.length - 실패 - 라벨빠짐
    const 줄 = []
    if (올림) 줄.push(`코멘트 ${올림}건을 올렸습니다${캡처빠짐 ? `. 화면 캡처 ${캡처빠짐}건은 붙이지 못했습니다` : ''}`)
    if (라벨빠짐) 줄.push(`${라벨빠짐}건은 이슈만 만들어지고 라벨은 붙지 않았습니다. 이 프로젝트에서 Reporter 이상 권한이 있어야 합니다`)
    if (실패) 줄.push(`${실패}건은 올리지 못했습니다. 목록에서 이유를 보세요`)
    알림(줄.join('. '))
  })
  목록그리기() // 새로 고치기 전에 담아 둔 것

  // 겹쳐 있으면 가장 안쪽 요소. 바깥 영역을 가리키는 스펙이 안쪽 요소를 가리지 않게
  function elementAt(e) {
    const hits = targets.filter((t) => t.vis && t.el && (t.el === e.target || t.el.contains(e.target)))
    return hits.find((t) => !hits.some((o) => o.el !== t.el && t.el.contains(o.el))) ?? hits[0]
  }
  // 본문 전체('개요')처럼 화면을 거의 덮는 요소. 번호 핀을 붙이지 않는다
  const 넓이 = (el) => {
    const r = el.getBoundingClientRect()
    return r.width * r.height
  }
  const 큼 = (el) =>
    el === document.body || el === document.documentElement || el.tagName === 'MAIN' || el.id === 'root' || el.getAttribute('role') === 'main' || 넓이(el) > innerWidth * innerHeight * 0.5
  // 큰 요소이거나 찍은 요소보다 훨씬 큰 요소(표 전체 등)에 걸린 항목. 코멘트 모드에서는 여기 말고 실제로 찍은 요소에 단다
  const 넓다 = (el, target) => 큼(el) || 넓이(el) > 넓이(target) * 6
  const 찍을곳 = (e) => {
    const hit = elementAt(e)
    return hit && !넓다(hit.el, e.target) ? hit : null
  }

  /* ---------------- 코멘트 모드인 동안만 화면 클릭을 가로챈다 ---------------- */
  // 패널이 열려 있어도 화면은 그대로 눌러진다. 서랍을 열고 체크를 눌러 보며 옆에서 설명을 읽게.
  // 화면 → 설명은 번호 핀으로 간다. 코멘트 모드: 클릭 = 그 자리에 작성 창, 드래그 = 범위 코멘트.
  // 캡처 단계에서 가로채야 프론트 코드보다 먼저 잡는다. 패널·버튼·핀·작성 창(host) 안에서 난 일은 건드리지 않는다.
  let 드래그 = null
  let 끌고뗌 = false // 드래그 직후 브라우저가 한 번 더 쏘는 click 을 먹는다

  addEventListener(
    'pointerdown',
    (e) => {
      if (!코멘트모드 || e.button !== 0 || e.composedPath().includes(host)) return
      e.preventDefault() // 입력칸에 커서가 들어가거나 글자가 선택되지 않게. click 은 그대로 온다
      e.stopPropagation() // 앱의 pointerdown 처리기에도 안 가게
      끌고뗌 = false
      // 쓰던 글이 있으면 범위를 잡지 않는다. 뒤따르는 click 에서 그 창으로 돌려보낸다
      드래그 = 쓰던글() ? null : { x: e.clientX, y: e.clientY, moved: false }
    },
    true,
  )

  addEventListener(
    'pointermove',
    (e) => {
      if (!드래그) return
      const w = Math.abs(e.clientX - 드래그.x)
      const h = Math.abs(e.clientY - 드래그.y)
      if (!드래그.moved && w < 6 && h < 6) return
      드래그.moved = true
      Object.assign(sel.style, {
        display: 'block',
        left: `${Math.min(e.clientX, 드래그.x)}px`,
        top: `${Math.min(e.clientY, 드래그.y)}px`,
        width: `${w}px`,
        height: `${h}px`,
      })
    },
    true,
  )

  addEventListener(
    'pointerup',
    (e) => {
      if (!드래그) return
      const d = 드래그
      드래그 = null
      sel.style.display = 'none'
      if (!d.moved) return // 그냥 클릭 - click 처리기가 맡는다
      e.preventDefault()
      e.stopPropagation()
      끌고뗌 = true
      영역코멘트({
        left: Math.min(e.clientX, d.x),
        top: Math.min(e.clientY, d.y),
        right: Math.max(e.clientX, d.x),
        bottom: Math.max(e.clientY, d.y),
        width: Math.abs(e.clientX - d.x),
        height: Math.abs(e.clientY - d.y),
      })
    },
    true,
  )

  addEventListener(
    'click',
    (e) => {
      // 사람이 누른 클릭만 받는다. 도구가 대신 누르는 것까지 코멘트 자리로 잡으면 작성 창이 엉뚱하게 열리고 앱에도 안 간다
      if (!코멘트모드 || !e.isTrusted || e.composedPath().includes(host)) return
      if (끌고뗌) {
        끌고뗌 = false
        e.preventDefault()
        e.stopPropagation()
        return
      }
      // 코멘트 모드 동안 화면의 클릭은 앱으로 가지 않는다
      e.preventDefault()
      e.stopPropagation()
      if (쓰던글지키기()) return
      const hit = 찍을곳(e)
      if (hit) 작성열기(hit, e)
      else 임의코멘트(e.target, e)
    },
    true,
  )

  addEventListener(
    'mousemove',
    (e) => {
      if (!코멘트모드 || e.composedPath().includes(host)) {
        hover.style.display = 'none'
        return
      }
      // 기획안에 없는 요소도 찍을 수 있으니 마우스 아래 요소를 그대로 보여 준다
      const el = 찍을곳(e)?.el ?? (e.target !== document.body && e.target !== document.documentElement ? e.target : null)
      if (!el) {
        hover.style.display = 'none'
        return
      }
      const r = el.getBoundingClientRect()
      Object.assign(hover.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width}px`, height: `${r.height}px` })
    },
    true,
  )

  // Esc: 작성 창 → 코멘트 모드 → 패널 순으로 하나씩 닫는다.
  // 창 단계에서 먼저 받아, 도구가 닫은 Esc 는 앱(서랍 등)으로 넘기지 않는다. 한 번에 하나만 닫히게
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return
      const 받음 = () => {
        e.stopPropagation()
        e.preventDefault()
      }
      if (작성중) {
        if (composer.querySelector('.mention')) return // 멤버 목록이 떠 있으면 그것부터 닫는다(멘션달기가 받는다)
        받음()
        return 작성닫기()
      }
      const el = root.activeElement ?? document.activeElement
      // 글자를 입력하는 중이면 그 칸의 Esc 다. 체크박스·라디오는 입력칸이 아니라 넘어간다
      if (el?.matches?.('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])')) return
      if (코멘트모드) {
        받음()
        return setComment(false)
      }
      // 앱의 서랍·창·펼침 메뉴·고르개 목록이 떠 있으면 Esc 는 그것을 닫는 데 쓴다. 패널은 그대로 둔다
      const 앱팝업 = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')].some(
        (x) => x.getClientRects().length,
      )
      if (open && !앱팝업) setOpen(false)
    },
    true,
  )

  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab')
    if (!b) return
    if (고치는중) return 알림('고치던 칸을 저장하거나 취소해 주세요')
    탭 = b.dataset.tab
    쓰기('sessionStorage', 'pk.tab', 탭)
    renderPanel(true)
  })

  // 지금 어느 브랜치를 보고 있는지 패널 머리에 띄운다.
  // 동료가 자기 브랜치를 보면서 남의 화면 얘기를 하는 사고를 막는다.
  async function 지금상태() {
    try {
      // 공유 링크에는 서버가 없다. 구울 때 그 기획 건 화면에 박아둔 값을 읽는다.
      const d = 혼자서
        ? { branch: window.__PK_PLAN?.branch ?? null, mockMode: 'all' }
        : await (await fetch(`${BASE}/status`)).json()
      브랜치 = d.branch ?? null
      $('path').textContent = location.pathname + (브랜치 ? ` · ${브랜치}` : '')
      $('path').title = [
        브랜치 ? `프론트 브랜치: ${브랜치}` : '프론트 브랜치를 읽지 못했습니다. .env의 FRONT_REPO를 확인하세요',
        `목업: ${d.mockMode}`,
      ].join(' · ')
    } catch {
      /* 다음에 */
    }
  }

  // 기획 건마다 프론트 갈래가 달라 화면 자체가 다른 프로그램이다. 그래서 건을 바꾸는 것은
  // 같은 화면 안에서 값을 갈아끼우는 게 아니라 그 건의 자리로 넘어가는 일이 된다.
  function 기획건고르개() {
    const s = $('plan')
    const 건들 = (혼자서 && window.__PK_PLANS) || []
    if (건들.length < 2) return s.remove()
    s.innerHTML = 건들.map((p) => `<option value="${esc(p.slug)}">${esc(p.title)}</option>`).join('')
    s.value = window.__PK_PLAN?.slug ?? 건들[0].slug
    s.addEventListener('change', () => {
      const 건 = 건들.find((p) => p.slug === s.value)
      // 뿌리 실행기가 이 값을 받아 그 건의 화면을 띄우고 주소를 start 로 되돌린다
      if (건) location.href = `/?plan=${encodeURIComponent(건.slug)}&go=${encodeURIComponent(건.start ?? '/')}`
    })
  }
  기획건고르개()

  // 프론트 개발자가 이 건이 바꾼 코드를 받아 간다. 파일은 공유 링크 밖에 있어 깃랩 로그인 뒤 그 사람 권한으로 받는다(scripts/bundle.js 코드변경)
  function 코드받기() {
    const b = $('patch')
    const 건 = 건가지()
    if (!혼자서 || !건?.patch || !window.__pkGitlab?.설정됨 || !window.__PK_GITLAB?.pagesProject) return b.remove()
    b.addEventListener('click', async () => {
      if (!window.__pkGitlab.로그인됨()) return window.__pkGitlab.login()
      try {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(await window.__pkGitlab.patch(건.slug))
        a.download = `${건.slug}.patch`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
        알림(`${건.slug}.patch 를 받았습니다. 파일 맨 위에 얹는 법과 지울 데모 줄이 있습니다`)
      } catch (err) {
        if (err.needLogin) return window.__pkGitlab.login()
        알림(err.message)
      }
    })
  }
  코드받기()

  // 내 컴퓨터에서 띄운 도구에서 공유 링크를 다시 굽고 올린다(프록시가 npm run bundle -- --skip-build → npm run deploy).
  // pages 가지를 통째로 덮어쓰니 실수로 누르지 않게 두 번 누른다. 굽는 데 몇 분 걸려 진행을 2초마다 묻는다
  function 올리기단추() {
    const b = $('publish')
    if (혼자서) return b.remove()
    const 진행 = { bundle: '묶음 굽는 중…', deploy: '올리는 중…' }
    let 지난 = null
    let 확인타이머 = 0
    async function 살피기(올려 = false) {
      let s
      try {
        s = await (await fetch(`${BASE}/publish`, 올려 ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : undefined)).json()
      } catch {
        return void setTimeout(살피기, 5000) // 프록시가 잠깐 안 뜬 상태
      }
      if (지난 && 지난 !== s.state && s.state === 'done') 알림('공유 링크에 올렸습니다. 깃랩 파이프라인이 끝나면(1~2분) 링크에 보입니다')
      if (지난 && 지난 !== s.state && s.state === 'fail') 알림(`올리지 못했습니다. ${s.message} · 단추에 마우스를 올리면 마지막 기록이 보입니다`)
      지난 = s.state
      b.disabled = s.state in 진행
      b.textContent = 진행[s.state] ?? '공유 링크에 올리기'
      b.title = s.state === 'fail' ? s.log || s.message : '화면정의서와 데모 화면을 다시 묶어 공유 링크에 올립니다 (npm run bundle → deploy)'
      if (s.state in 진행) setTimeout(살피기, 2000)
    }
    b.addEventListener('click', () => {
      clearTimeout(확인타이머)
      if (!b.classList.contains('sure')) {
        b.classList.add('sure')
        b.textContent = '한 번 더 누르면 올립니다'
        확인타이머 = setTimeout(() => {
          b.classList.remove('sure')
          b.textContent = '공유 링크에 올리기'
        }, 4000)
        return
      }
      b.classList.remove('sure')
      살피기(true)
    })
    살피기()
  }
  올리기단추()

  // 공유 링크에는 한 자리에 여러 경우(성공·실패·느림)가 같이 실려 온다.
  // 기획안대로 처리되는지 보려면 보는 사람이 직접 실패 화면을 눌러볼 수 있어야 한다.
  function 목업고르개() {
    const 칸 = $('mocks')
    const 묶음들 = (혼자서 && window.__pkMock?.묶음들) || []
    // 경우가 하나뿐인 자리는 고를 것이 없으니 내놓지 않는다. 다른 건 전용 자리도 이 건에서는 눌러도 아무 일이 없어 뺀다
    const 고를것 = 묶음들.filter((g) => g.options.length > 1 && (!g.plans || g.plans.some((p) => 이건이름().includes(p))))
    if (!고를것.length) return

    // 경우마다 적어둔 시나리오 정보. 화면을 어지럽히지 않게 이름 옆 꼬리와 마우스를 올리면 뜨는 설명으로만 보인다.
    const 꼬리 = (o) =>
      [{ tbd: '정책 미정', proposed: '정책 제안' }[String(o.policy).toLowerCase()], o.be_review && 'BE 확인 필요']
        .filter(Boolean)
        .map((s) => ` · ${s}`)
        .join('')
    const 설명 = (g, o) =>
      [
        `${g.label}: ${o.label}${o.id ? `  (${o.id})` : ''}`,
        '목업 응답입니다. 실제 서버에서는 아직 확인하지 않았습니다.',
        o.policy && `정책: ${o.policy}`,
        o.expect?.length && `기대 화면:\n${o.expect.map((e) => `  - ${e}`).join('\n')}`,
        o.be_review && `BE 확인 필요: ${o.be_review}`,
      ]
        .filter(Boolean)
        .join('\n')

    for (const g of 고를것) {
      const s = document.createElement('select')
      s.className = 'mock'
      const 지금 = window.__pkMock.지금(g.key)
      s.innerHTML =
        g.options.map((o, i) => `<option value="${i}" title="${esc(설명(g, o))}">${esc(g.label)}: ${esc(o.label)}${esc(꼬리(o))}</option>`).join('') +
        `<option value="-1">${esc(g.label)}: 목업 끔</option>`
      s.value = String(지금)
      s.title = g.options[지금] ? 설명(g, g.options[지금]) : `${g.label} · 경우를 골라 화면이 어떻게 바뀌는지 봅니다`
      s.addEventListener('change', () => window.__pkMock.고르기(g.key, Number(s.value)))
      칸.appendChild(s)
    }
  }
  목업고르개()

  /* ---------------- 기획 도구 개선 요청 ---------------- */
  // 보는 사람이 이 도구에 바라는 점을 남긴다. 도구 저장소(.env 의 KIT_GITLAB_PROJECT)에 이슈 하나로 올라간다.
  // 기획안 자리와 상관없는 글이라 코멘트 모드와 따로 왼쪽 아래 작은 버튼으로 둔다. 첫 줄이 이슈 제목이 된다
  const kit = $('kit')
  const kitBox = $('kitBox')
  kit.hidden = !(혼자서 ? window.__pkGitlab?.개선요청됨 : 설정.kit)
  function 개선요청그리기() {
    // 공유 링크는 보는 사람 깃랩 계정으로 올린다. 로그인하러 다녀오면 쓰던 글이 날아가니 쓰기 전에 로그인부터
    kitBox.innerHTML =
      혼자서 && !window.__pkGitlab.로그인됨()
        ? `<div class="cmt"><div class="hd">기획 도구 개선 요청</div><p class="hint">깃랩에 로그인하면 남길 수 있습니다</p>
            <div class="acts"><button class="gl-login" type="button">깃랩 계정으로 로그인</button><button class="ghost cancel" type="button">닫기</button></div></div>`
        : `<div class="cmt"><div class="hd">기획 도구 개선 요청</div>
            <textarea placeholder="불편했던 점이나 있었으면 하는 기능을 적어 주세요. 첫 줄이 제목이 됩니다."></textarea>
            <div class="acts"><button class="send" type="button">등록</button><button class="ghost cancel" type="button">취소</button><span class="hint">기획 도구 저장소에 이슈로 남습니다</span></div>
            <p class="err"></p></div>`
    kitBox.querySelector('textarea')?.focus()
  }
  // 닫아도 쓰던 글은 둔다. 다시 열면 이어 쓴다. 취소·등록하면 비운다
  const 개선요청닫기 = (비움 = false) => {
    kit.classList.remove('on')
    if (비움) kitBox.innerHTML = ''
  }
  $('kitBtn').addEventListener('click', () => {
    if (kit.classList.contains('on')) return 개선요청닫기()
    kit.classList.add('on')
    const ta = kitBox.querySelector('textarea')
    if (ta?.value.trim()) ta.focus()
    else 개선요청그리기()
  })
  kitBox.addEventListener('click', async (e) => {
    if (e.target.closest('.cancel')) return 개선요청닫기(true)
    if (e.target.closest('.gl-login')) return window.__pkGitlab.login()
    const btn = e.target.closest('.send')
    const text = kitBox.querySelector('textarea')?.value.trim()
    if (!btn || !text) return
    btn.disabled = true
    btn.textContent = '등록 중…'
    // 도구를 고치는 사람이 같은 자리를 다시 열어 볼 수 있게 어디서 쓴 글인지 붙인다
    const payload = {
      title: `[개선 요청] ${text.split('\n', 1)[0].trim().slice(0, 80)}`,
      description: [
        '## 내용',
        '',
        text,
        '',
        '## 보던 곳',
        '',
        `* 화면 : ${location.pathname}`,
        ...(window.__PK_PLAN?.title ? [`* 기획 건 : ${window.__PK_PLAN.title}`] : []),
        `* 도구 : ${혼자서 ? '공유 링크' : '내 PC'}`,
      ].join('\n'),
    }
    try {
      let made
      if (혼자서) made = await window.__pkGitlab.kitRequest(payload)
      else {
        const res = await fetch(`${BASE}/kit-request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        made = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(made.message ?? '등록하지 못했습니다')
      }
      개선요청닫기(true)
      알림(`개선 요청을 남겼습니다 (${호스트} #${made.iid})`)
    } catch (err) {
      // 공유 링크 출입증이 만료됐으면 다시 로그인 칸으로
      if (err.needLogin) return 개선요청그리기()
      kitBox.querySelector('.err').textContent = String(err.message).slice(0, 160)
      btn.disabled = false
      btn.textContent = '등록'
    }
  })

  // 공유 링크에서 깃랩 로그인을 마치고 돌아온 길이면 여기서 출입증으로 바꾼다.
  const 깃랩복귀 = 혼자서 && window.__pkGitlab ? window.__pkGitlab.돌아옴().catch(() => false) : Promise.resolve(false)

  if (읽기('sessionStorage', 열림키) === 'true') setOpen(true)

  가이드불러오기()
  깃랩복귀.then(() => fetchSpecs()).then(fetchComments).then(지금상태)
  setInterval(지금상태, 10000)
  setInterval(fetchSpecs, POLL_MS)
  setInterval(fetchComments, 5000)
})()
