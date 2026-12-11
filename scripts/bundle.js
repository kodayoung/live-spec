// 공유 링크용 정적 묶음을 만든다.  실행: npm run bundle  (커밋이 바뀐 건만 빌드하려면 npm run bundle -- --skip-build)
//
// 백엔드도 기획 도구 서버도 없이 브라우저만으로 도는 한 덩어리를 만든다.
//   기획 건별 프론트 빌드 + 목업 + 받아둔 응답 + 기획안 설명 + 스티커 스크립트
//
// 기획 건마다 프론트 갈래가 다르다. 갈래가 다르면 화면 자체가 다른 프로그램이라
// 하나의 파일로 합칠 수 없다. 그래서 건마다 주소 아래 자기 자리를 주고(/license/ 같은),
// 툴바에서 옮겨 다니게 한다. 링크는 하나다.
//
// 코멘트는 보는 사람이 자기 계정으로 쓴다. 깃랩은 로그인, 깃허브는 본인 토큰(.env 의 COMMENT_PROVIDER 를 따른다).
// 토큰은 묶음에 넣지 않는다 - 넣으면 링크를 받은 누구나 그 계정으로 글을 쓸 수 있다.
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { specsForRoute, guideOf, 기준of, 이력of, 스펙문제 } from '../proxy/specs.js'
import { 프로젝트 } from '../proxy/project.js'

const OUT = path.resolve('public')
const SPEC_OUT = path.join(OUT, '__spec')
const BUILDS = path.resolve('.builds')
const RECORDED = 프로젝트('mocks', 'recorded')
const 바뀐것만빌드 = process.argv.includes('--skip-build')

/* ── 기획 건 목록 ─────────────────────────────────────────── */

const 기획건들 = (() => {
  try {
    const list = parse(fs.readFileSync(프로젝트('plans.yaml'), 'utf8')) ?? []
    return list.filter((p) => p?.slug && p?.repo)
  } catch {
    return []
  }
})()

if (!기획건들.length) {
  console.error('plans.yaml 에 기획 건이 없습니다. slug / title / repo 를 적어주세요.')
  process.exit(1)
}

const git = (repo, args, env) => {
  try {
    return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', env }).trim()
  } catch {
    return ''
  }
}

/** 그 갈래의 지금 커밋. 커밋 안 한 수정이 있으면 -dirty 를 붙인다. 뺄곳을 주면 그 폴더만 바꾼 커밋·수정은 없는 셈 친다 */
function 커밋(repo, 뺄곳 = []) {
  const 범위 = 뺄곳.length ? ['--', '.', ...뺄곳.map((p) => `:(exclude)${p}`)] : []
  // describe --dirty 는 프론트 레포에 index.lock 을 잡는다. 잠금 없이 diff 로 본다.
  // status 는 autocrlf 워크트리에서 줄바꿈만 다른 파일도 고친 것으로 본다. safecrlf 를 끄는 건 줄바꿈 경고를 안 찍으려고
  const sha = git(repo, ['log', '-1', '--format=%h', ...범위])
  const 고친것 = sha && git(repo, ['-c', 'core.safecrlf=false', 'diff', 'HEAD', '--name-only', ...범위], { ...process.env, GIT_OPTIONAL_LOCKS: '0' })
  return sha ? (고친것 ? `${sha}-dirty` : sha) : null
}

/* ── 코드 변경 ─────────────────────────────────────────────── */

// 프론트 개발자가 패널의 [코드 받기]로 그 건이 바꾼 코드를 받아 develop 에 얹는다(git apply --3way).
// 공개 폴더(public/) 밖 patches/ 에 두고 deploy 가 pages 가지에 같이 싣는다. Pages 주소로는 안 열리고
// 깃랩 API 로만 받으니 그 저장소 Reporter 이상만 받는다.
const PATCHES = path.resolve('patches')

/** 그 건이 develop 과 갈라진 뒤 커밋한 변경 전부. 1부 갈래들은 이력이 섞여 앞 건 것만 떼어 낼 수 없어 develop 에서 통째로 뜬다.
 *  화면정의서와 이 가지가 새로 만든 데모 전용 파일(가짜 데이터·확인 순서 상자·검토용 데모 상자)은 제품에 안 들어가니 뺀다.
 *  제품 파일에 남은 데모 연결 줄은 개발자가 지운다. README 는 안 읽으니 지울 곳을 파일 맨 위에 적는다(첫 diff 앞 글은 git apply 가 건너뛴다) */
function 코드변경(plan) {
  if (plan.slug === 'develop') return false
  const 기준 = git(plan.repo, ['rev-parse', '--verify', '-q', 'origin/develop']) ? 'origin/develop' : 'develop'
  try {
    // 이 가지가 새로 만든 데모 전용 파일만 뺀다. develop 에 원래 있던 demo 파일을 고친 건 남긴다
    const 데모파일 = git(plan.repo, ['-c', 'core.quotepath=false', 'diff', '--name-only', '--diff-filter=A', `${기준}...HEAD`]).split('\n').filter((f) => /demo/i.test(f))
    const 글 = execFileSync(
      'git',
      ['-C', plan.repo, '-c', 'core.quotepath=false', 'diff', '--binary', `${기준}...HEAD`, '--', '.', ':(exclude)docs/화면정의서', ...데모파일.map((f) => `:(exclude,literal)${f}`)],
      { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    if (!글.length) return false
    // 파일마다 'demo' 가 든 더한 줄 수
    const 연결 = new Map()
    let 파일
    for (const 줄 of 글.toString('utf8').split('\n')) {
      if (줄.startsWith('+++ ')) 파일 = 줄.slice(6)
      else if (줄.startsWith('+') && /demo/i.test(줄)) 연결.set(파일, (연결.get(파일) ?? 0) + 1)
    }
    const 바탕 = 기준of(plan.repo)
    const 머리 = [
      `${plan.title ?? plan.slug} · ${git(plan.repo, ['rev-parse', '--abbrev-ref', 'HEAD'])} ${git(plan.repo, ['log', '-1', '--format=%h'])}`,
      `develop ${바탕 ? `${바탕.sha}(${바탕.date}) ` : ''}에서 갈라진 뒤 커밋한 프론트 변경입니다. develop 에서 git apply --3way 로 얹습니다.`,
      'develop 에서 새 가지를 따서 이 파일 하나만 얹으세요. 다른 건 파일을 이미 얹은 가지에 겹쳐 얹으면 같은 파일을 두 번 만들려다 통째로 실패합니다.',
      '',
      '이 가지가 새로 만든 데모 전용 파일(이름에 demo 가 든 파일: 가짜 데이터, 확인 순서 상자, 검토용 데모 상자)은 뺐습니다.',
      ...(연결.size
        ? [
            '아래 파일에 데모를 띄우려고 넣은 줄이 남아 있습니다. demo 로 찾아 지우세요.',
            '뺀 데모 파일을 부르는 import 줄은 얹은 뒤 빌드 오류로도 드러납니다.',
            ...[...연결].map(([f, n]) => `  ${f}  (${n}줄)`),
          ]
        : []),
      '',
      '',
    ].join('\n')
    fs.writeFileSync(path.join(PATCHES, `${plan.slug}.patch`), Buffer.concat([Buffer.from(머리), 글]))
    return true
  } catch (err) {
    console.warn(`  ${plan.slug}: 코드 변경을 뜨지 못했습니다 - ${String(err.stderr ?? err.message).trim().slice(-300)}`)
    return false
  }
}

// 공유 링크를 올리는 저장소(scripts/deploy-pages.sh 와 같은 규칙: PAGES_REPO, 없으면 이 도구 가지의 원격). 패널이 여기서 코드 변경을 받는다
const pages저장소 = (process.env.PAGES_REPO || git('.', ['remote', 'get-url', git('.', ['config', `branch.${git('.', ['branch', '--show-current'])}.remote`]) || 'origin']))
  .replace(/\.git$/, '')
  .replace(/^(?:[a-z+]+:\/\/[^/]+\/|[^@/]+@[^:]+:)/i, '') // git@host:그룹/저장소 · https://host/그룹/저장소 → 그룹/저장소

/** 그 갈래를 자기 자리(/slug/)에 맞게 빌드한다. 자리 이름이 주소에 들어가므로 빌드할 때 알려줘야 한다. */
function 빌드(plan) {
  const 결과 = path.join(BUILDS, plan.slug)
  // 빌드한 커밋을 옆에 적어 둔다. 결과 폴더 안에 두면 public/ 으로 같이 실려 나간다
  const 기록 = `${결과}.sha`
  const 지금 = 커밋(plan.repo, ['docs/화면정의서']) // 화면정의서만 고친 건 화면 빌드와 무관하다
  if (바뀐것만빌드 && fs.existsSync(path.join(결과, 'index.html'))) {
    const 전 = fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim() : null
    // 기록이 없는 예전 빌드는 손대지 않는다. 다시 구우려면 .builds/{slug} 를 지운다
    if (!전 || (전 === 지금 && !지금.endsWith('-dirty'))) {
      console.log(`  ${plan.slug}: 전에 빌드한 것을 그대로 씁니다${전 ? ` (${전})` : ' (빌드 커밋 기록 없음)'}`)
      return 결과
    }
    console.log(`  ${plan.slug}: 코드가 바뀌었습니다 (${전} → ${지금})`)
  }
  if (!fs.existsSync(path.join(plan.repo, 'node_modules'))) {
    console.warn(`  ${plan.slug}: 건너뜁니다 - ${plan.repo} 에서 pnpm install 을 한 번 해주세요`)
    return null
  }
  console.log(`  ${plan.slug}: 빌드 중… (${plan.repo})`)
  try {
    // 그 갈래에 설치된 vite 를 node 로 바로 돌린다. npx.cmd 는 최신 Node 가 윈도우에서 셸 없이 못 돌린다(EINVAL).
    const vite = createRequire(path.resolve(plan.repo, 'package.json')).resolve('vite/package.json')
    execFileSync(process.execPath, [
      path.join(path.dirname(vite), 'bin', 'vite.js'),
      'build',
      `--base=/${plan.slug}/`,
      '--outDir',
      결과,
      '--emptyOutDir',
    ], { cwd: plan.repo, stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      console.error(`  ${plan.slug}: 빌드 실패 - 이 갈래에 vite 가 없습니다 (그 워크트리에서 pnpm install 을 확인하세요)`)
      return null
    }
    // 원인은 대개 맨 끝에 찍힌다
    console.error(`  ${plan.slug}: 빌드 실패 - ${String(err.stderr ?? err.message).slice(-500)}`)
    return null
  }
  if (!fs.existsSync(path.join(결과, 'index.html'))) return null
  if (지금) fs.writeFileSync(기록, 지금)
  return 결과
}

/* ── 목업 ─────────────────────────────────────────────────── */

// 같은 주소에 여러 경우(성공·실패·느림)를 적어두면 한 묶음으로 만든다.
// 도구로 돌 때는 routes.yaml 을 고쳐 가며 보지만, 링크를 받은 사람은 그럴 수 없다.
// 그래서 경우를 전부 실어 보내고 화면에서 고르게 한다. enabled 는 "처음에 뭘 보여줄까"가 된다.
//
// 이름 규칙: "공지 등록 · 성공" - 가운뎃점 앞이 묶음 이름, 뒤가 경우 이름.
const 묶음맵 = new Map()
try {
  const 원본 = parse(fs.readFileSync(프로젝트('mocks', 'routes.yaml'), 'utf8')) ?? []
  for (const r of 원본) {
    if (!r?.path) continue
    let body = ''
    if (r.file) {
      try {
        body = fs.readFileSync(프로젝트('mocks', r.file), 'utf8')
      } catch {
        console.warn(`  목업 응답 파일을 못 읽어 건너뜁니다: mocks/${r.file}`)
        continue
      }
    }
    const method = String(r.method ?? 'GET').toUpperCase()
    const key = `${method} ${r.path}`
    const [묶음이름, 경우이름] = String(r.name ?? r.path).split('·').map((s) => s.trim())
    const g = 묶음맵.get(key) ?? { key, method, path: r.path, label: 묶음이름, options: [], pick: -1 }
    if (r.enabled !== false && g.pick === -1) g.pick = g.options.length
    if (r.plans) g.plans = [].concat(r.plans) // 고르개를 이 건들 툴바에만 띄운다
    // 따옴표 없이 "a: b" 를 쓰면 YAML 이 객체로 읽는다. 글자로 돌리고 알려준다
    const 글 = (v, 이름) => {
      if (v == null) return null
      if (typeof v === 'object') {
        console.warn(`  ${r.name ?? r.path}: ${이름} 형식이 이상합니다 - 작은따옴표로 감싸세요`)
        return JSON.stringify(v)
      }
      return String(v)
    }
    // name 은 도구(proxy/mock.js)가 꼬리표에 쓰는 이름과 같아야 한다
    g.options.push({
      name: String(r.name ?? r.path),
      label: 경우이름 || 묶음이름,
      status: r.status ?? 200,
      delay: r.delay ?? 0,
      body,
      // 시나리오 정보 (모두 선택). 고르개에서 보는 사람에게 보여준다
      id: r.id ?? null,
      policy: r.policy ?? null,
      be_review: 글(r.be_review, 'be_review'),
      expect: [].concat(r.expect ?? []).map((v) => 글(v, 'expect')),
    })
    묶음맵.set(key, g)
  }
} catch (err) {
  // 파일이 없으면 규칙 없이 간다. 깨졌으면 멈춘다 - 목업이 몰래 빠진 링크가 더 나쁘다
  if (err.code !== 'ENOENT') {
    console.error('mocks/routes.yaml 을 못 읽었습니다:', err.message)
    process.exit(1)
  }
}
const 묶음들 = [...묶음맵.values()]

/* 받아둔 응답 (MOCK_MODE=record 로 모은 것) */
const mocks = {}
if (fs.existsSync(RECORDED)) {
  for (const f of fs.readdirSync(RECORDED).filter((x) => x.endsWith('.json'))) {
    try {
      mocks[path.basename(f, '.json')] = JSON.parse(fs.readFileSync(path.join(RECORDED, f), 'utf8'))
    } catch {
      console.warn(`  깨진 응답은 건너뜁니다: ${f}`)
    }
  }
}

/* ── 기획안 설명 ──────────────────────────────────────────── */

const all = specsForRoute(null, undefined, 기획건들)
if (스펙문제().length) {
  console.error('화면정의서 파일에 문제가 있어 묶음을 굽지 않습니다. 위 ⚠ 를 고친 뒤 다시 해 주세요.')
  process.exit(1)
}
const byRoute = {}
for (const spec of all) {
  const key = spec.route ?? ''
  ;(byRoute[key] ??= []).push(spec)
}

/** 첫 화면에 띄울 그 건의 수정 범위. 화면정의서에서 추가·변경 항목이 있는 화면과 그 수를 센다.
 *  코드 변경 파일 수는 안 쓴다 - 1부 갈래들은 이력이 섞여 앞 건 변경까지 같이 잡힌다 */
function 바뀌는화면(plan) {
  const 화면 = new Map()
  for (const s of specsForRoute(null, plan.slug, 기획건들)) {
    if (!s.plans) continue // develop 기획안 스펙은 지금 제품 그대로다
    const 이름 = s.screen ?? s.route ?? ''
    const c = 화면.get(이름) ?? { screen: 이름, route: s.route ?? plan.start ?? '/', 추가: 0, 변경: 0 }
    for (const e of s.elements ?? []) if (e.change === '추가' || e.change === '변경') c[e.change]++
    화면.set(이름, c)
  }
  return [...화면.values()].filter((c) => c.추가 + c.변경).sort((a, b) => a.screen.localeCompare(b.screen, 'ko'))
}

/* ── 만들기 ───────────────────────────────────────────────── */

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(SPEC_OUT, { recursive: true })
fs.rmSync(PATCHES, { recursive: true, force: true }) // plans.yaml 에서 뺀 건 파일이 남아 올라가지 않게
fs.mkdirSync(PATCHES)

console.log('기획 건별로 화면을 빌드합니다.')
const 실은건 = []
const 확인순서 = {} // 건마다 확인 순서(기획 도구에 적어 둔 것, 없으면 데모 원문). 서버가 없으니 구울 때 읽어 둔다
for (const plan of 기획건들) {
  const dist = 빌드(plan)
  if (!dist) continue
  fs.cpSync(dist, path.join(OUT, plan.slug), { recursive: true })
  // 프론트는 public/ 그림(로고 등)을 "/assets/images/…" 처럼 뿌리 주소로 부른다. 건 자리 안에만 두면 404 라 뿌리에도 깐다.
  // 같은 이름이면 먼저 실은 건 것이 남는다. 건마다 그림이 달라지면 건별로 갈라야 한다
  const 정적 = path.join(plan.repo, 'public')
  if (fs.existsSync(정적)) fs.cpSync(정적, OUT, { recursive: true, force: false })
  실은건.push({
    slug: plan.slug,
    title: plan.title ?? plan.slug,
    ...(plan.covers && { covers: [].concat(plan.covers) }),
    start: plan.start ?? '/',
    branch: git(plan.repo, ['rev-parse', '--abbrev-ref', 'HEAD']) || null,
    commit: git(plan.repo, ['log', '-1', '--format=%h %s']) || null,
    sha: 커밋(plan.repo),
    history: 이력of(plan),
    base: 기준of(plan.repo),
    patch: 코드변경(plan),
    screens: 바뀌는화면(plan),
  })
  확인순서[plan.slug] = guideOf(plan.slug, [plan])
}

if (!실은건.length) {
  console.error('실을 수 있는 기획 건이 하나도 없습니다.')
  process.exit(1)
}

/* 기획 도구 자기 파일들. 건마다 같은 것을 쓰므로 뿌리에 한 벌만 둔다. */
for (const f of ['locator.js', 'overlay.js', 'standalone.js', 'gitlab-browser.js', 'github-browser.js']) {
  fs.copyFileSync(path.resolve('overlay', f), path.join(SPEC_OUT, f))
}
// 코멘트 화면 캡처 도구. 오버레이가 /__spec/capture.js 로 import 한다
fs.copyFileSync(path.resolve('node_modules/modern-screenshot/dist/index.mjs'), path.join(SPEC_OUT, 'capture.js'))
fs.writeFileSync(path.join(SPEC_OUT, 'specs-by-route.json'), JSON.stringify(byRoute), 'utf8')
fs.writeFileSync(path.join(SPEC_OUT, 'guides.json'), JSON.stringify(확인순서), 'utf8')

// 깃랩 설정. 비밀값은 없다 - 앱 번호와 주소뿐이라 그대로 내보내도 된다.
const 깃랩 = {
  host: process.env.GITLAB_URL ?? '',
  project: process.env.GITLAB_PROJECT_ID ?? '',
  labels: process.env.GITLAB_LABELS ?? '',
  clientId: process.env.GITLAB_OAUTH_CLIENT_ID ?? '',
  redirect: process.env.PAGES_URL ?? '',
  kitProject: process.env.KIT_GITLAB_PROJECT ?? '', // 기획 도구 개선 요청을 남길 도구 저장소
  pagesProject: pages저장소, // [코드 받기]가 patches/ 를 읽을 저장소(pages 가지)
  // 코멘트를 해결 처리할 수 있는 깃랩 아이디(쉼표로 여럿). 없으면 기대 계정 한 명, 그것도 없으면 누구나
  resolvers: process.env.GITLAB_RESOLVERS || process.env.GITLAB_EXPECTED_USER || '',
}

// 깃허브로 굽는 경우(COMMENT_PROVIDER=github). 코멘트·[코드 받기]가 깃허브 API 를 보고, 링크는 깃허브 Pages 로 올린다.
// 비밀값은 없다. 저장소 이름과 주소뿐이다. 보는 사람은 자기 토큰을 브라우저에 넣는다(overlay/github-browser.js)
const 깃허브로 = (process.env.COMMENT_PROVIDER || 'gitlab').toLowerCase() === 'github'
const 깃허브 = 깃허브로
  ? {
      url: process.env.GITHUB_URL ?? '',
      repo: process.env.GITHUB_REPO ?? '',
      labels: process.env.GITHUB_LABELS ?? '',
      captureBranch: process.env.GITHUB_CAPTURE_BRANCH ?? '',
      redirect: process.env.PAGES_URL ?? '',
      kitRepo: process.env.KIT_GITHUB_REPO ?? '',
      pagesProject: pages저장소,
      resolvers: process.env.GITHUB_RESOLVERS || process.env.GITHUB_EXPECTED_USER || '',
    }
  : null
// 깃허브 Pages 는 저장소 이름 아래(<계정>.github.io/<저장소>/)에 뜬다. 이 묶음은 뿌리 주소(/)를 쓰므로
// 개인·조직 사이트(<계정>.github.io 저장소)나 사용자 도메인이어야 한다
if (깃허브로 && /^https?:\/\/[^/]+\/[^/?#]+/.test(process.env.PAGES_URL ?? '')) {
  console.warn(`⚠  PAGES_URL(${process.env.PAGES_URL})이 하위 경로입니다. 공유 링크는 뿌리 주소에서만 돕니다 (docs/sharing.md 깃허브 Pages)`)
}

// 깃랩 Pages 는 파일을 10분 캐시한다(max-age=600). 다시 올려도 한 번 열어 본 사람은 옛 도구 파일을 받는다.
// 구울 때마다 바뀌는 꼬리(?v=)를 도구 파일 주소에 붙여 새로 받게 한다. 프론트 빌드 파일은 이름에 해시가 있어 괜찮다
const 구운때 = Date.now().toString(36)

// <script> 안에 박는 값. 결정.md·녹화 응답 글에 </script> 가 들어 있어도 페이지가 끊기지 않게 < 를 바꿔 둔다(proxy/server.js 와 같은 방식)
const 스크립트값 = (v) => JSON.stringify(v).replace(/</g, '\\u003c')
// 공유 링크 첫 화면 제목(.env 의 PAGES_TITLE)
const 제목 = process.env.PAGES_TITLE || '기획 검토'

/** 건마다 자기 index.html 에 스크립트를 끼워 넣는다. */
function 끼우기(plan) {
  const idx = path.join(OUT, plan.slug, 'index.html')
  let html = fs.readFileSync(idx, 'utf8')
  const 넣을것 = [
    `<script>window.__PK_MOCKS=${스크립트값(mocks)};`,
    `window.__PK_STANDALONE=true;`,
    `window.__PK_MOCK_GROUPS=${스크립트값(묶음들)};`,
    깃허브
      ? `window.__PK_GITHUB=${스크립트값({ ...깃허브, branch: plan.branch, sha: plan.sha })};`
      : `window.__PK_GITLAB=${스크립트값({ ...깃랩, branch: plan.branch, sha: plan.sha })};`,
    `window.__PK_PLAN=${스크립트값(plan)};`,
    `window.__PK_PLANS=${스크립트값(실은건.map(({ slug, title, start }) => ({ slug, title, start })))};`,
    `window.__PK_CONF=${스크립트값({ links: process.env.ISSUE_LINKS ?? '', menus: process.env.MENU_ROUTES ?? '' })};`,
    `window.__PK_BUILD=${스크립트값(구운때)};</script>`,
    `<script src="/__spec/standalone.js?v=${구운때}"></script>`,
    `<script src="/__spec/gitlab-browser.js?v=${구운때}"></script>`,
    ...(깃허브 ? [`<script src="/__spec/github-browser.js?v=${구운때}"></script>`] : []),
    `<script src="/__spec/locator.js?v=${구운때}"></script>`,
    `<script defer src="/__spec/overlay.js?v=${구운때}"></script>`,
  ].join('')

  // standalone 은 앱보다 먼저 와야 한다. 앱이 첫 요청을 보내기 전에 가로채야 하므로.
  const 앱 = html.match(/<script[^>]*type="module"[^>]*><\/script>/)
  html = 앱 ? html.replace(앱[0], 넣을것 + 앱[0]) : html.replace('</body>', `${넣을것}</body>`)

  // 토큰이 묶음에 섞여 들어가면 링크를 받은 누구나 그 계정으로 깃랩에 글을 쓸 수 있다.
  // 실수로 한 번이라도 새어 나가면 되돌릴 수 없으니, 내보내기 전에 여기서 막는다.
  for (const key of ['GITLAB_TOKEN', 'GITHUB_TOKEN', 'CHECK_PW', 'FIGMA_TOKEN']) {
    const 값 = process.env[key]
    if (값 && 값.length > 8 && html.includes(값)) {
      console.error(`중단: ${key} 값이 묶음에 섞여 들어갔습니다. 내보내지 않습니다.`)
      process.exit(1)
    }
  }
  fs.writeFileSync(idx, html, 'utf8')
  // 그 건 안에서 깊은 주소로 바로 들어와도 앱이 뜨게
  fs.copyFileSync(idx, path.join(OUT, plan.slug, '404.html'))
}
실은건.forEach(끼우기)

/* 뿌리 화면 - 목록이자 실행기.
 *
 * 왜 이렇게 하나: 기획 건을 /license/ 같은 하위 자리에 두면 화면 주소도 /license/설정/… 이 된다.
 * 그런데 프론트의 화면 전환기는 앞에 붙은 /license/ 를 모른다(코드에 basepath 가 없고, 우리는
 * 프론트 코드를 고치지 않는다). 그래서 주소는 원래대로 두고, 고른 건의 화면만 이 자리에서
 * 통째로 불러와 띄운다. 그림 파일은 건별 자리(/license/assets/…)에 그대로 있어서 섞이지 않는다.
 *
 * 고른 건은 브라우저에 적어둬 새로고침해도 유지된다. 링크로 건네려면 ?plan=license 를 붙인다.
 */
const 실행기 = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${제목}</title>
<style>
 :root{color-scheme:dark}
 body{margin:0;padding:48px 16px;font:15px/1.7 "Malgun Gothic",system-ui,sans-serif;background:#111827;color:#f9fafb}
 main{max-width:640px;margin:0 auto}
 h1{font-size:20px;margin:0 0 4px}
 p.sub{margin:0 0 28px;opacity:.6;font-size:13px}
 ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
 li{background:#1f2937;border-radius:8px}
 li a{display:block;padding:14px 16px;color:#f9fafb;text-decoration:none;font-weight:600;border-radius:8px}
 li a:hover{background:#374151}
 li small{display:block;margin-top:2px;opacity:.5;font-size:12px;font-weight:400}
 .head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
 .pills{display:flex;gap:6px;flex:none}
 .pill{font-size:12px;font-weight:700;line-height:20px;padding:0 8px;border-radius:999px}
 .pill.add{background:rgba(59,130,246,.2);color:#93c5fd}
 .pill.mod{background:rgba(245,158,11,.18);color:#fcd34d}
 details{padding:0 16px 12px;font-size:13px}
 summary{cursor:pointer;color:#9ca3af}
 ul.scope{gap:0;margin-top:8px;padding-top:6px;border-top:1px solid #374151}
 ul.scope li{background:none}
 ul.scope a{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:4px 0;font-weight:400}
 ul.scope a:hover{background:none}
 ul.scope a:hover b{text-decoration:underline}
 ul.scope i,ul.scope em{font-style:normal;color:#6b7280}
 ul.scope em{margin-right:6px}
 ul.scope .pill{font-size:11px;font-weight:600;line-height:18px;padding:0 6px}
 footer{margin-top:28px;font-size:12px;opacity:.5}
</style></head><body><main id="여기"></main>
<script>
(function () {
  var 건들 = ${스크립트값(실은건)}
  var 적어둔곳 = 'pk.plan'
  var q = new URLSearchParams(location.search)
  var 아는건 = function (s) { return 건들.some(function (p) { return p.slug === s }) }

  // 링크로 건네받았으면 그걸 기억하고 주소를 깨끗하게 되돌린다
  var 넘어온것 = q.get('plan')
  if (넘어온것 && 아는건(넘어온것)) {
    try { localStorage.setItem(적어둔곳, 넘어온것) } catch (e) {}
    history.replaceState(null, '', q.get('go') || '/')
  }

  var 지금건 = null
  try { 지금건 = localStorage.getItem(적어둔곳) } catch (e) {}
  if (!아는건(지금건)) 지금건 = null

  // 뿌리 주소를 그냥 열었으면 목록부터 보여준다.
  // 깃랩 로그인에서 돌아온 길(?code=)은 예외다. 보던 건을 띄워야 그 건의 오버레이가 로그인 코드를 받는다
  if (!넘어온것 && !q.has('code') && location.pathname === '/') {
    document.getElementById('여기').innerHTML =
      '<h1>' + ${스크립트값(제목)} + '</h1>' +
      '<p class="sub">보고 싶은 기획 건을 고르세요. 화면 안에서도 서로 옮겨 다닐 수 있습니다.</p><ul>' +
      건들.map(function (p) {
        var 주소 = function (go) { return '/?plan=' + p.slug + '&go=' + encodeURIComponent(go) }
        var 글 = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') }
        // 추가는 파랑, 변경은 주황 알약 (패널의 추가·변경 색과 같은 뜻). 0 은 뺀다
        var 알약 = function (추가, 변경) {
          return '<span class="pills">' + (추가 ? '<span class="pill add">추가 ' + 추가 + '개</span>' : '') +
            (변경 ? '<span class="pill mod">변경 ' + 변경 + '개</span>' : '') + '</span>'
        }
        var 화면 = p.screens || []
        var 합 = function (k) { return 화면.reduce(function (n, s) { return n + s[k] }, 0) }
        var 있는화면 = {}
        화면.forEach(function (s) { 있는화면[s.screen] = true })
        // 목록에 윗화면이 있으면 들여 쓰고 남은 이름만, 없으면 메뉴 경로는 흐리게 화면 이름은 굵게
        var 줄 = function (s) {
          var 조각 = s.screen.split(' > ')
          var 깊이 = 0
          var 윗 = 0
          for (var i = 조각.length - 1; i > 0; i--) {
            if (!있는화면[조각.slice(0, i).join(' > ')]) continue
            if (!윗) 윗 = i
            깊이++
          }
          var 이름 = 윗
            ? '<em>└</em><b>' + 글(조각.slice(윗).join(' > ')) + '</b>'
            : (조각.length > 1 ? '<i>' + 글(조각.slice(0, -1).join(' > ')) + ' > </i>' : '') + '<b>' + 글(조각[조각.length - 1]) + '</b>'
          return '<li style="padding-left:' + 깊이 * 18 + 'px"><a href="' + 주소(s.route) + '"><span>' + 이름 + '</span>' + 알약(s.추가, s.변경) + '</a></li>'
        }
        // 개발팀이 건을 열기 전에 어느 화면을 얼마나 고치는지 보게 한다. 화면을 누르면 그 화면으로 바로 간다
        var 범위 = 화면.length
          ? '<details><summary>바뀌는 화면 ' + 화면.length + '개</summary><ul class="scope">' + 화면.map(줄).join('') + '</ul></details>'
          : ''
        return '<li><a href="' + 주소(p.start) + '"><div class="head"><span>' + 글(p.title) + '<small>' + (p.branch || '') + '</small></span>' +
          (화면.length ? 알약(합('추가'), 합('변경')) : '') + '</div></a>' + 범위 + '</li>'
      }).join('') +
      '</ul><footer>실제 서버에 연결하지 않습니다. 데이터는 검토용으로 미리 만들어 둔 것입니다.</footer>'
    return
  }

  // 깃랩 로그인에서 돌아왔으면 로그인 누르던 화면 주소로 바꿔 놓고 띄운다. ?code= 는 남겨 둬야 오버레이가 받는다.
  // pk.gl.back 은 overlay/gitlab-browser.js 가 로그인 직전에 적어 두는 칸이다
  if (q.has('code')) {
    var 전 = null
    try { 전 = sessionStorage.getItem('pk.gl.back') } catch (e) {}
    if (전) history.replaceState(null, '', 전.split('?')[0] + location.search)
  }

  // 고른 건의 화면을 이 자리에 통째로 띄운다
  var 건 = 지금건 || 건들[0].slug
  // 캐시에 있어도 깃랩에 바뀌었는지 물어본다(안 바뀌었으면 304 로 짧게 끝난다). 새로 구운 도구 파일 주소(?v=)가 여기 들어 있다
  fetch('/' + 건 + '/index.html', { cache: 'no-cache' })
    .then(function (r) { return r.text() })
    .then(function (html) { document.open(); document.write(html); document.close() })
    .catch(function () { location.replace('/') })
})()
</script></body></html>`

fs.writeFileSync(path.join(OUT, 'index.html'), 실행기, 'utf8')
// 깊은 주소로 바로 들어와도 같은 실행기가 받는다 (깃랩 Pages 는 없는 주소에 404.html 을 돌려준다)
fs.writeFileSync(path.join(OUT, '404.html'), 실행기, 'utf8')
// 깃허브 Pages 는 Jekyll 이 _ 로 시작하는 폴더(__spec/)를 빼 버린다. 이 빈 파일이 있으면 그대로 내보낸다
if (깃허브로) fs.writeFileSync(path.join(OUT, '.nojekyll'), '')

/* ── 보고 ─────────────────────────────────────────────────── */

const 파일수 = fs.readdirSync(OUT, { recursive: true }).length
const 요소수 = all.reduce((n, s) => n + (s.elements ?? []).length, 0)
console.log('\n공유용 묶음을 만들었습니다 → public/')
for (const p of 실은건) console.log(`  /${p.slug}  ${p.title}  (${p.branch})${p.patch ? '  · 코드 변경 patches/' + p.slug + '.patch' : ''}`)
console.log(`  목업: 자리 ${묶음들.length}곳 · 골라볼 수 있는 자리 ${묶음들.filter((g) => g.options.length > 1).length}곳`)
console.log(`  받아둔 응답: ${Object.keys(mocks).length}건`)
console.log(`  기획안 스펙: 화면 ${all.length}개 · 요소 ${요소수}개`)
console.log(`  파일 ${파일수}개`)
console.log('\n확인: npx serve public   ·  올리기: npm run deploy')
if (깃허브로) {
  if (!깃허브.repo) console.log('  코멘트: 꺼짐. .env 에 GITHUB_REPO 를 넣으세요.')
} else if (!깃랩.clientId || !깃랩.redirect) {
  console.log('  코멘트: 꺼짐. 깃랩에 앱을 등록하고 .env 에 GITLAB_OAUTH_CLIENT_ID / PAGES_URL 을 넣으세요.')
}
