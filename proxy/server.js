// 중간 창구(프록시).
// 브라우저 → localhost:4000 (여기) → 프론트 개발 서버 → 백엔드
// 하는 일 세 가지:
//   1. 목업 규칙에 걸리는 요청만 가짜로 답한다
//   2. HTML 응답에 설명 스티커 스크립트를 끼워 넣는다
//   3. 나머지는 그대로 통과시킨다
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import httpProxy from 'http-proxy'
import { findMock, sendMock, mocksServedSince } from './mock.js'
import { specsForRoute, planOf, guideOf, 이력of, 고치기 } from './specs.js'
import { kbStatus, refreshRemote } from './kb.js'
import { remoteStatus } from './kbremote.js'
import * as comments from './comments.js'
import { historyOf } from './history.js'
import { PROJECT_DIR, 프로젝트 } from './project.js'

const FRONT_URL = process.env.FRONT_URL ?? 'http://localhost:3000'
const PORT = Number(process.env.PORT ?? 4000)
const MOCK_MODE = process.env.MOCK_MODE ?? 'partial' // off | partial | all | record
const RECORD_DIR = 프로젝트('mocks', 'recorded')
// 받아 둔 응답 파일 이름. 받아적을 때와 꺼내 줄 때(MOCK_MODE=all) 같은 이름을 쓴다
// 목록 응답(페이지의 content 또는 배열)의 줄 수. 목록이 아니면 null
const 줄수 = (j) => (Array.isArray(j) ? j.length : Array.isArray(j?.content) ? j.content.length : null)
const 받아둔파일 = (method, pathname) => path.join(RECORD_DIR, `${method}_${pathname.replace(/^\/+/, '').replace(/[\/:*?"<>|]/g, '_')}.json`)

const OVERLAY_BASE = '/__spec'
// 지금 띄운 프론트가 plans.yaml 의 어느 기획 건인지. 그 건 전용 스펙(plans:)만 보여 준다
const FRONT_REPO = process.env.FRONT_REPO ?? ''
const 건 = planOf(FRONT_REPO)
const PLAN = 건?.slug ?? null
const 이건 = 건 ? [{ slug: 건.slug, covers: 건.covers, repo: FRONT_REPO }] : [] // 이 건 화면정의서는 갈래의 docs/화면정의서 에서 읽는다
// locator.js 가 먼저 와야 한다. overlay.js 가 그 안의 규칙을 쓴다.
const OVERLAY_FILES = {
  'locator.js': path.resolve('overlay/locator.js'),
  'overlay.js': path.resolve('overlay/overlay.js'),
  // 코멘트 화면 캡처 도구. 오버레이가 처음 캡처할 때만 import 한다
  'capture.js': path.resolve('node_modules/modern-screenshot/dist/index.mjs'),
}
// 오버레이도 어느 건인지 안다. 그 건이 손대지 않은 화면에서는 번호 대신 손댄 화면 목록을 보인다
// 제품마다 다른 값. 오버레이가 window.__PK_CONF 로 받는다(공유 링크는 bundle.js 가 같은 꼴로 굽는다)
const 제품설정 = { links: process.env.ISSUE_LINKS ?? '', menus: process.env.MENU_ROUTES ?? '', kit: comments.kitReady, host: comments.hostName }
// 개정 이력은 결정.md 를 화면을 열 때마다 다시 읽는다. 결정이 늘어도 프록시를 다시 띄우지 않아도 보이게
const overlayTag = () =>
  `<script>window.__PK_PLAN=${JSON.stringify(건 && { ...건, history: 이력of(건) }).replace(/</g, '\\u003c')};` +
  `window.__PK_CONF=${JSON.stringify(제품설정).replace(/</g, '\\u003c')}</script>` +
  `<script src="${OVERLAY_BASE}/locator.js"></script><script src="${OVERLAY_BASE}/overlay.js"></script>`

// 화면 파일(.tsx, .css, 이미지)이 아니라 "데이터를 가져오는 요청"만 골라내는 기준
const 쉼표목록 = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
const API_PREFIXES = 쉼표목록(process.env.API_PREFIXES || '/api')
const isApi = (pathname) => API_PREFIXES.some((prefix) => pathname.startsWith(prefix))

// 목업에 안 걸린 쓰기 요청을 어떻게 할지. 테스트 서버는 다른 개발·QA 와 같이 쓴다.
//   pass = 그대로 보냄 / warn = 보내고 콘솔에 경고 / block = 막고 403
let WRITE_POLICY = (process.env.WRITE_POLICY || 'pass').trim().toLowerCase()
if (!['pass', 'warn', 'block'].includes(WRITE_POLICY)) {
  // 지키는 장치라 모르는 값이면 막는 쪽으로 둔다
  console.warn(`[설정] WRITE_POLICY=${process.env.WRITE_POLICY} 는 모르는 값입니다 - block 으로 동작합니다 (pass / warn / block)`)
  WRITE_POLICY = 'block'
}
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
// 로그인·로그아웃·세션 확인은 쓰기라도 막으면 화면을 아예 못 쓴다. 그 API 주소를 .env 의 AUTH_PASS_PATHS 에 적는다.
// 같이 쓰는 테스트 계정을 바꾸는 요청(비밀번호 재설정 등)은 넣지 않는다.
const AUTH_PASS = new Set(쉼표목록(process.env.AUTH_PASS_PATHS))
const isAuth = (pathname) => AUTH_PASS.has(pathname)

const proxy = httpProxy.createProxyServer({
  target: FRONT_URL,
  ws: true, // 자동 새로고침(HMR)용 웹소켓도 넘긴다
  changeOrigin: true,
  xfwd: true,
  selfHandleResponse: true, // HTML 에 스크립트를 끼워 넣으려면 응답을 직접 다뤄야 한다
  // 없으면 요청마다 새 연결 + Connection: close 라 브라우저 쪽 연결까지 매번 끊긴다.
  // 화면 모듈 수백 개 중 연결 하나만 실패해도 앱이 빈 화면이 된다
  agent: new http.Agent({ keepAlive: true }),
})

proxy.on('proxyReq', (proxyReq, req) => {
  // 압축돼서 오면 본문을 열어볼 수 없다. 로컬이라 압축 이득도 없으니 끈다.
  proxyReq.removeHeader('accept-encoding')
  // 화면 요청에는 "안 바뀌었으면 보내지 마" 를 떼어낸다. 304 로 오면 본문이 없어서
  // 스크립트를 끼워 넣을 수가 없고, 브라우저는 스크립트 없는 옛날 HTML 을 쓰게 된다.
  if ((req.headers.accept ?? '').includes('text/html')) {
    proxyReq.removeHeader('if-none-match')
    proxyReq.removeHeader('if-modified-since')
  }
})

proxy.on('proxyRes', (proxyRes, req, res) => {
  const headers = { ...proxyRes.headers }

  // Domain=... 이 붙어 있으면 localhost:4000 에서 쿠키가 버려진다. 떼어내고 host-only 로 만든다.
  if (headers['set-cookie']) {
    headers['set-cookie'] = headers['set-cookie'].map((c) => c.replace(/;\s*Domain=[^;]*/gi, ''))
  }

  const pathname = req.url.split('?')[0]
  if (isApi(pathname)) console.log(`[실제] ${req.method} ${pathname} → ${proxyRes.statusCode}`)

  // 받아 적기: 진짜 응답을 그대로 흘려보내면서 사본을 남긴다.
  // 화면을 한 번 훑으면 공유용 가짜 데이터가 저절로 쌓인다.
  // 실패 응답은 적지 않는다. 세션이 끊겨 401 이 오면 멀쩡한 사본이 에러로 덮이기 때문이다.
  const 성공 = proxyRes.statusCode >= 200 && proxyRes.statusCode < 300
  if (MOCK_MODE === 'record' && 성공 && isApi(pathname) && (headers['content-type'] ?? '').includes('json')) {
    const chunks = []
    res.writeHead(proxyRes.statusCode, headers)
    proxyRes.on('data', (c) => {
      chunks.push(c)
      res.write(c)
    })
    proxyRes.on('end', () => {
      res.end()
      try {
        const body = Buffer.concat(chunks).toString('utf8')
        const 새것 = JSON.parse(body) // 깨진 건 안 적는다
        fs.mkdirSync(RECORD_DIR, { recursive: true })
        const file = 받아둔파일(req.method, pathname)
        const 처음 = !fs.existsSync(file)
        // 같은 주소를 조건만 바꿔 여러 번 부르는 화면이 있다(분류를 고른 목록 등). 줄이 더 적은 목록은
        // 받아 둔 목록을 덮지 않는다 - 마지막에 부른 빈 목록이 공유 링크의 목록을 비우지 않게.
        // 줄 수만 견준다. 조건별로 다른 응답이 필요해지면 주소+조건으로 나눠 적는다
        let 전 = null
        try {
          전 = 처음 ? null : 줄수(JSON.parse(fs.readFileSync(file, 'utf8')))
        } catch {
          /* 깨진 사본은 새것으로 덮는다 */
        }
        const 지금 = 줄수(새것)
        if (전 !== null && 지금 !== null && 지금 < 전) return
        fs.writeFileSync(file, body, 'utf8')
        if (처음) console.log(`[받아적음] ${req.method} ${pathname} → mocks/recorded/${path.basename(file)}`)
      } catch {
        /* JSON 이 아니면 넘어간다 */
      }
    })
    return
  }

  if (!(headers['content-type'] ?? '').includes('text/html')) {
    res.writeHead(proxyRes.statusCode, headers)
    proxyRes.pipe(res)
    return
  }

  const chunks = []
  proxyRes.on('data', (c) => chunks.push(c))
  proxyRes.on('end', () => {
    let body = Buffer.concat(chunks).toString('utf8')
    const 태그 = overlayTag()
    body = body.includes('</body>') ? body.replace('</body>', `${태그}</body>`) : body + 태그
    // 본문을 고쳤으니 프론트 서버가 준 캐시 검증표는 더 이상 유효하지 않다.
    // 그대로 넘기면 브라우저가 304 를 받고 스크립트 없는 옛날 HTML 을 다시 쓴다.
    delete headers['content-length']
    delete headers.etag
    delete headers['last-modified']
    res.writeHead(proxyRes.statusCode, {
      ...headers,
      'content-length': Buffer.byteLength(body),
      'cache-control': 'no-store',
    })
    res.end(body)
  })
})

proxy.on('error', (err, req, res) => {
  const down = err.code === 'ECONNREFUSED'
  const message = down
    ? `프론트 개발 서버(${FRONT_URL})가 꺼져 있습니다.\n프론트 레포에서 먼저 pnpm dev 를 실행한 뒤 새로고침하세요.`
    : `프록시 오류: ${err.message}`
  console.error(`\n⚠  ${message}\n`)
  if (res.writableEnded) return
  if (typeof res.writeHead === 'function') {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(message)
  } else {
    res.destroy() // 웹소켓 업그레이드는 socket 이 넘어온다
  }
})

const bad = (message) => Object.assign(new Error(message), { status: 400 })

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => {
      raw += c
      if (raw.length > 6e6) reject(new Error('본문이 너무 큽니다')) // 코멘트에 붙는 화면 캡처(data URL)까지
    })
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(bad('JSON 형식이 아닙니다'))
      }
    })
    req.on('error', reject)
  })

// 윈도 cmd 가 찾는 bash 는 WSL 일 수 있다. 배포 스크립트는 깃에 딸린 bash 로 돌린다(못 찾으면 npm run deploy 그대로)
function 배포명령() {
  if (process.platform !== 'win32') return 'npm run deploy'
  try {
    const bash = path.resolve(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe')
    if (fs.existsSync(bash)) return `"${bash}" scripts/deploy-pages.sh`
  } catch {
    /* 깃이 PATH 에 없다 */
  }
  return 'npm run deploy'
}

// 패널 [공유 링크에 올리기]의 진행 상태. idle → bundle → deploy → done | fail. 한 번에 하나만 돈다
let 올림 = { state: 'idle' }
function 올리기() {
  if (['bundle', 'deploy'].includes(올림.state)) return
  const 끝줄 = [] // 실패하면 패널에 보일 마지막 몇 줄. 줄바꿈 경고는 뺀다
  const 돌려 = (state, 명령) =>
    new Promise((ok, no) => {
      올림 = { state }
      console.log(`↑  공유 링크 올리기: ${명령}`)
      // 입력을 막아 git 이 계정을 물으며 멈추지 않게 하고, 그래도 20분 넘게 걸리면 끊는다
      const p = spawn(명령, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
      const 끊기 = setTimeout(() => p.kill(), 20 * 60_000)
      p.on('close', () => clearTimeout(끊기))
      const 받기 = (c) => {
        for (const 줄 of String(c).split(/\r?\n/)) if (줄.trim() && !줄.startsWith('warning: in the working copy')) 끝줄.push(줄)
        끝줄.splice(0, 끝줄.length - 15)
      }
      p.stdout.on('data', 받기)
      p.stderr.on('data', 받기)
      p.on('error', no)
      p.on('close', (code) => (code === 0 ? ok() : no(new Error(`${명령} 실패 (종료 코드 ${code})`))))
    })
  돌려('bundle', 'npm run bundle -- --skip-build')
    .then(() => 돌려('deploy', 배포명령()))
    .then(
      () => {
        올림 = { state: 'done', at: new Date().toISOString() }
        console.log('✓  공유 링크에 올렸습니다')
      },
      (err) => {
        올림 = { state: 'fail', message: err.message, log: 끝줄.join('\n') }
        console.error(`⚠  공유 링크 올리기 실패: ${err.message}\n${올림.log}`)
      },
    )
}

const json = (res, data) => {
  const body = JSON.stringify(data)
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

const server = http.createServer((req, res) => {
  const [pathname, query = ''] = req.url.split('?')

  // 도구 창구(/__spec)는 이 도구 화면에서 부른 것만 받는다. 도구가 내 토큰으로 글을 쓰기 때문이다.
  //   Host 확인 = 남의 도메인을 127.0.0.1 로 돌려 붙는 수법(DNS 리바인딩) 차단
  //   Origin 확인 = 다른 로컬 웹페이지가 보내는 쓰기 차단 / JSON 만 = 몰래 보내는 폼 전송 차단
  if (pathname.startsWith(`${OVERLAY_BASE}/`)) {
    const 내주소 = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]
    const origin = req.headers.origin
    const 거절 = (code, message) => {
      req.resume()
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ message }))
    }
    if (!내주소.includes(req.headers.host)) return 거절(403, '이 도구 주소로만 부를 수 있습니다')
    if (req.method === 'POST') {
      if (origin && !내주소.some((h) => origin === `http://${h}`)) return 거절(403, '다른 페이지에서 보낸 요청입니다')
      if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return 거절(415, 'application/json 으로 보내야 합니다')
    }
  }

  // 1) 기획 도구 자신의 파일
  const overlayFile = pathname.startsWith(`${OVERLAY_BASE}/`) && OVERLAY_FILES[pathname.slice(OVERLAY_BASE.length + 1)]
  if (overlayFile) {
    // 파일이 없으면(npm install 전이라 capture.js 가 없는 등) 서버를 죽이지 않고 404. 오버레이는 캡처 실패로 처리한다
    let 내용
    try {
      내용 = fs.readFileSync(overlayFile)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(`없는 파일입니다: ${path.basename(overlayFile)}`)
    }
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(내용)
    return
  }
  // 지금 무엇을 보고 있는지 (툴바 표시용)
  if (pathname === `${OVERLAY_BASE}/status`) {
    return comments.frontBranch().then(
      (branch) => json(res, { branch, mockMode: MOCK_MODE }),
      () => json(res, { branch: null, mockMode: MOCK_MODE }),
    )
  }

  if (pathname === `${OVERLAY_BASE}/history`) {
    const q = new URLSearchParams(query)
    return historyOf(q.get('menu'), q.get('pageId'), q.get('marker')).then(
      (data) => json(res, data),
      (err) => json(res, { off: true, message: String(err.message).slice(0, 200) }),
    )
  }
  if (pathname === `${OVERLAY_BASE}/all.json`) {
    return json(res, specsForRoute(null, PLAN, 이건)) // 이 기획 건에서 보이는 것 전부
  }
  if (pathname === `${OVERLAY_BASE}/guide`) {
    return json(res, guideOf(PLAN, 이건) ?? null)
  }
  // 패널 [고치기]. 이 건 화면정의서 YAML 에 바로 쓴다. 공유 링크에는 서버가 없어 이 길도 없다
  if (pathname === `${OVERLAY_BASE}/edit` && req.method === 'POST') {
    return readBody(req)
      .then((b) => {
        if (건?.covers) throw new Error('합본은 갈래 사본이라 고치지 않습니다. 원래 기획 건 갈래에서 고쳐 주세요.')
        고치기(이건, b)
        json(res, { ok: true })
      })
      .catch((err) => {
        res.writeHead(err.status ?? 500, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ message: err.message }))
      })
  }
  if (pathname === `${OVERLAY_BASE}/publish`) {
    req.resume()
    if (req.method === 'POST') 올리기()
    return json(res, 올림)
  }
  // ── 코멘트(깃랩 또는 깃허브 이슈). 토큰은 여기서만 쓰고 브라우저로 내려보내지 않는다.
  if (pathname.startsWith(`${OVERLAY_BASE}/comments`) || pathname === `${OVERLAY_BASE}/members` || pathname === `${OVERLAY_BASE}/kit-request`) {
    const fail = (err) => {
      console.error(`⚠  ${comments.hostName} 호출 실패: ${err.message}`)
      res.writeHead([400, 404].includes(err.status) ? err.status : err.status === 401 || err.status === 403 ? 403 : 502, {
        'Content-Type': 'application/json; charset=utf-8',
      })
      res.end(JSON.stringify({ message: err.message, created: err.created }))
    }
    if (!comments.ready) {
      req.resume()
      return json(res, { off: true, message: comments.status() })
    }
    const q = new URLSearchParams(query)

    if (req.method === 'GET' && pathname === `${OVERLAY_BASE}/members`) {
      return comments.members(q.get('q') ?? '').then((list) => json(res, list), fail)
    }
    // 기획 도구 개선 요청. 제목·본문은 오버레이가 짓고 여기서는 도구 저장소(.env 의 KIT_GITLAB_PROJECT, 깃허브면 KIT_GITHUB_REPO)에 올리기만 한다
    if (pathname === `${OVERLAY_BASE}/kit-request`) {
      return readBody(req)
        .then(async (b) => {
          if (!comments.kitReady) throw bad(`개선 요청이 꺼져 있습니다. .env에 ${comments.kitEnv}를 넣어 주세요`)
          const title = String(b.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 250)
          const description = String(b.description ?? '').trim().slice(0, 20000)
          if (!title || !description) throw bad('내용이 없습니다')
          json(res, await comments.addKitRequest(title, description))
        })
        .catch(fail)
    }
    // 메뉴는 라벨 이름이 된다. 쉼표는 라벨 구분자로 읽으므로 뺀다
    const 메뉴 = (v) => String(v ?? '').replace(/,/g, '').trim()
    const 번호 = (v) => (/^\d+$/.test(String(v)) ? String(v) : null)

    if (req.method === 'GET') {
      const menu = 메뉴(q.get('menu'))
      if (!menu) return json(res, { threads: [] })
      return comments.listThreads(menu).then((threads) => json(res, { threads, listUrl: comments.listUrl(menu) }), fail)
    }
    if (req.method === 'POST') {
      return readBody(req)
        .then(async (b) => {
          const iid = 번호(b.iid)
          const body = String(b.body ?? '').trim()
          // 화면 캡처가 왔으면 첨부로 올려 본문 끝에 붙인다. 글을 읽는 쪽은 toThread 가 다시 떼어 image 로 준다.
          // 캡처 때문에 코멘트를 잃지 않는다. 못 올리면 글만 올리고 captureDropped 로 화면에 알린다
          let captureDropped = false
          const 캡처붙임 = async (text) => {
            if (!b.image) return text
            try {
              return `${text}\n\n${await comments.upload(b.image)}`
            } catch (err) {
              console.error(`⚠  화면 캡처를 ${comments.hostName}에 올리지 못해 글만 올립니다: ${err.message}`)
              captureDropped = true
              return text
            }
          }
          if (pathname.endsWith('/resolve')) {
            if (!iid) throw bad('이슈 번호가 없습니다')
            await comments.setResolved(iid, Boolean(b.resolved))
          } else if (iid) {
            if (!body) throw bad('답글 내용이 없습니다')
            await comments.reply(iid, body, 캡처붙임)
          } else {
            const menu = 메뉴(b.menu)
            if (!menu || !body) throw bad('메뉴나 내용이 없습니다')
            // 꼬리표 줄에 들어가는 값이다. [ ] 나 줄바꿈이 섞이면 가짜 꼬리표를 끼워 넣을 수 있다
            if (!/^[^[\]\r\n]+$/.test(String(b.specId ?? ''))) throw bad('요소 id가 올바르지 않습니다')
            if (!/^\/[^[\]\s]*$/.test(String(b.route ?? ''))) throw bad('화면 주소가 올바르지 않습니다')
            const [branch, sha] = await Promise.all([comments.frontBranch(), comments.frontSha()])
            // since = 페이지를 연 시각. 앱 안 화면 이동으로는 바뀌지 않는다. 그 뒤로 답한 목업만 붙인다.
            const mock = mocksServedSince(Number(b.since) || Date.now())
            const title = String(b.title ?? '').slice(0, 250) || `[${menu}] 화면 코멘트`
            // 본문 '위치' 칸의 한 줄씩 들어간다. 줄바꿈이 섞이면 칸이 깨지니 한 줄로 줄인다
            const 한줄 = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
            // 이슈를 본 사람이 그 화면을 바로 열 수 있게 공유 링크(있으면)의 그 화면 주소를 적는다. 내 PC 주소(localhost)는 남이 못 연다
            const link = process.env.PAGES_URL && PLAN ? `${process.env.PAGES_URL.replace(/\/?$/, '/')}?plan=${PLAN}&go=${b.route}` : ''
            const 곁 = { screen: 한줄(b.screen), item: 한줄(b.item), link }
            await comments.addThread(menu, title, { specId: b.specId, route: b.route, branch, sha, mock, at: b.at }, await 캡처붙임(body), 곁)
          }
          json(res, { ok: true, captureDropped })
        })
        .catch(fail)
    }
  }

  if (pathname === `${OVERLAY_BASE}/specs.json`) {
    const route = new URLSearchParams(query).get('route') ?? '/'
    return json(res, specsForRoute(route, PLAN, 이건))
  }

  // 2) 목업
  if (MOCK_MODE !== 'off') {
    const route = findMock(req.method, pathname)
    if (route) {
      const label = [route.name, route.status && route.status !== 200 ? `${route.status}` : null, route.delay ? `${route.delay}ms` : null]
        .filter(Boolean)
        .join(' · ')
      console.log(`[목업] ${req.method} ${pathname}${label ? `  (${label})` : ''}`)
      return sendMock(route, req, res)
    }
    if (MOCK_MODE === 'all' && isApi(pathname)) {
      // 공유 링크처럼 받아 둔 응답이 있으면 그걸 준다. 테스트 서버에 로그인하지 않고 데모 화면을 본다
      const 받아둔 = 받아둔파일(req.method, pathname)
      if (fs.existsSync(받아둔)) {
        req.resume()
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        return fs.createReadStream(받아둔).pipe(res)
      }
      console.warn(`[목업없음] ${req.method} ${pathname}  ← routes.yaml 에 추가하세요`)
      req.resume()
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ message: `목업이 없는 API입니다 (${req.method} ${pathname})` }))
      return
    }
  }

  // 3) 목업에 안 걸린 쓰기 요청 - 같이 쓰는 테스트 서버의 데이터를 바꾼다
  if (WRITE_POLICY !== 'pass' && isApi(pathname) && !READ_METHODS.has(req.method) && !isAuth(pathname)) {
    if (WRITE_POLICY === 'block') {
      console.warn(`[쓰기 막음] ${req.method} ${pathname}  ← 화면에서 확인하려면 routes.yaml 에 목업을 추가하세요`)
      req.resume()
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ message: `기획 도구가 쓰기 요청을 막았습니다 (${req.method} ${pathname}). .env의 WRITE_POLICY를 확인하세요` }))
      return
    }
    console.warn(`[쓰기] ${req.method} ${pathname}  ← 테스트 서버 데이터가 바뀝니다`)
  }

  // 4) 그대로 통과
  proxy.web(req, res)
})

server.on('upgrade', (req, socket, head) => proxy.ws(req, socket, head))

// 기획안을 깃랩에서 받아온다. 프론트가 백엔드에서 데이터를 받아오듯,
// 기획안이 갱신되면 동료가 아무것도 안 해도 반영된다.
const 원격새로고침 = () => refreshRemote().catch(() => {})
원격새로고침()
setInterval(원격새로고침, 5 * 60 * 1000)

// 이 PC 에서만 연다. 도구가 내 토큰으로 글을 쓰므로, 같은 망의 다른 PC 가 부르지 못하게 한다.
server.listen(PORT, '127.0.0.1', () => {
  console.log(`기획 도구 중간 창구: http://localhost:${PORT}  →  ${FRONT_URL}`)
  console.log(`프로젝트 폴더: ${PROJECT_DIR}`)
  const rs = remoteStatus()
  if (rs) console.log(rs)
  console.log(kbStatus())
  console.log(`기획 건: ${PLAN ?? '(plans.yaml 에 없는 갈래 - 기획 건 전용 스펙은 안 보입니다)'}`)
  console.log(comments.status())
  comments.whoami().then((me) => {
    if (!me) return
    if (me.error) return console.error(`⚠  ${comments.hostName} 토큰 확인 실패: ${me.error}`)
    if (me.scoped) return console.log(`${comments.hostName} 계정: 프로젝트 한정 토큰 (첫 코멘트 등록 때 작성자를 확인합니다)`)
    console.log(`${comments.hostName} 계정: ${me.name} (@${me.username})`)
    if (comments.EXPECTED && me.username !== comments.EXPECTED) {
      console.warn(`
⚠  기대한 계정(@${comments.EXPECTED})이 아닙니다. 이 계정으로 코멘트가 등록됩니다.`)
      console.warn(`   의도한 게 아니면 지금 멈추고 .env 의 ${comments.tokenEnv} 을 확인하세요.
`)
    }
  })
  console.log(`목업 모드: ${MOCK_MODE}  (off = 전부 실제 / partial = routes.yaml 만 가짜 / all = 전부 가짜 / record = 실제로 쓰면서 응답을 받아적음)`)
  if (MOCK_MODE === 'record') console.log(`받아적는 곳: ${path.relative(process.cwd(), RECORD_DIR)}`)
  console.log(`쓰기 요청: ${WRITE_POLICY}  (pass = 그대로 / warn = 보내고 경고 / block = 막음. 로그인·로그아웃은 항상 통과)`)
})
