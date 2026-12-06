// 화면 설명 스펙. specs/*.yaml 과 기획 건 갈래의 docs/화면정의서/*.yaml 을 읽어서 현재 화면 경로에 맞는 것만 골라준다.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { parse, parseDocument, isMap, isScalar, isSeq, Scalar } from 'yaml'
import { lookupKb } from './kb.js'
import { 프로젝트 } from './project.js'

const SPECS_DIR = 프로젝트('specs')
// 기획 건 화면정의서는 그 건의 데모 갈래 안 이 폴더에 둔다. 화면을 고친 커밋에 같이 실리게. 프로젝트 폴더 specs/ 에는 develop 기획안만
const 건폴더 = path.join('docs', '화면정의서')

const 직전 = new Map() // 폴더 → 직전에 잘 읽은 목록
const 알린오류 = new Map() // 폴더 → 직전에 알린 오류
// 파일마다 읽은 내용을 고친 시각과 함께 둔다. 패널이 1초마다 묻는데 YAML 100개를 매번 다시 읽으면
// 프록시가 그동안 화면 파일을 못 넘겨 화면이 느려지거나 빈 화면이 된다
const 읽은것 = new Map() // 파일 → { mtime, doc }

function loadDir(dir) {
  let files
  try {
    // specs/generated/ 같은 하위 폴더까지 훑는다
    files = fs
      .readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && /\.ya?ml$/.test(e.name))
      .map((e) => path.relative(dir, path.join(e.parentPath ?? e.path, e.name)))
  } catch (err) {
    if (err.code === 'ENOENT') return [] // 아직 스펙을 안 만든 상태
    throw err
  }

  const loaded = []
  const problems = []
  for (const file of files) {
    const full = path.join(dir, file)
    try {
      const mtime = fs.statSync(full).mtimeMs
      let 것 = 읽은것.get(full)
      if (!것 || 것.mtime !== mtime) {
        것 = { mtime, doc: parse(fs.readFileSync(full, 'utf8')) }
        읽은것.set(full, 것)
      }
      // plans: 는 늘 목록으로. 'user-info' 처럼 한 줄로 적어도 글자 일부가 맞는 건으로 새지 않게
      if (것.doc) loaded.push({ ...것.doc, ...(것.doc.plans != null && { plans: [].concat(것.doc.plans).map(String) }), _file: file })
    } catch (err) {
      읽은것.delete(full)
      problems.push(`${file}: ${err.message}`)
    }
  }

  if (problems.length) {
    const key = problems.join('|')
    if (알린오류.get(dir) !== key) {
      console.error(`\n⚠  스펙 파일을 읽지 못했습니다(${dir}). 직전에 읽은 내용을 계속 씁니다.\n   ${problems.join('\n   ')}\n`)
      알린오류.set(dir, key)
    }
    // 하나라도 깨졌으면 직전 내용을 그대로 유지한다 (화면에서 스티커가 통째로 사라지지 않게)
    return 직전.get(dir) ?? []
  }

  if (알린오류.delete(dir)) console.log(`✓  스펙 파일을 다시 읽었습니다(${dir}).`)
  직전.set(dir, loaded)
  return loaded
}

const 알린빠짐 = new Set() // plans: 없이 뺀 갈래 파일

/** 읽다 문제가 난 폴더·파일. 공유 묶음은 이게 있으면 굽지 않는다(그 건 화면정의서가 빠진 채 나가지 않게) */
export const 스펙문제 = () => [...알린오류.keys(), ...알린빠짐]

/** 그 항목이 보여 줄 건 이름들. 여러 건을 합친 갈래(합본)는 plans.yaml covers: 에 덮는 건을 적는다 */
export const 건이름들 = (건) => [건.slug, ...[].concat(건.covers ?? []).map(String)]

// 프로젝트 폴더의 develop 기획안 스펙과, 건마다 그 갈래의 docs/화면정의서. 건들 = [{ slug, repo, covers? }]
// 갈래 폴더 파일은 plans: 에 그 건(합본이면 덮는 건)이 적힌 것만 쓴다. 앞 갈래 위에 쌓은 갈래에는 앞 갈래 파일이 따라오므로 plans: 는 꼭 적는다
// _건: 어느 항목 갈래에서 읽었나. 공유 묶음은 건들을 한꺼번에 읽어, 합본과 원래 갈래에 같은 파일이 있으면 둘 다 들어온다
function loadAll(건들 = []) {
  return [
    ...loadDir(SPECS_DIR),
    ...건들.flatMap((건) => {
      const 이름 = 건이름들(건)
      return loadDir(path.join(건.repo, 건폴더))
        .filter((doc) => {
          const 파일 = path.join(건.repo, 건폴더, doc._file)
          if (!doc.plans && !알린빠짐.has(파일)) {
            알린빠짐.add(파일)
            console.error(`⚠  ${파일} 에 plans: 가 없어 뺍니다. 맨 위에 plans: [${건.slug}] 처럼 건 이름을 적어 주세요.`)
          }
          return doc.plans?.some((p) => 이름.includes(p))
        })
        .map((doc) => ({ ...doc, _건: 건.slug }))
    }),
  ]
}

// 경로 조각마다 * 를 쓸 수 있다. 예: /policy/agent/*/edit
// 레코드 id 가 들어가는 화면은 id 자리에 * 를 넣어야 어느 레코드에서든 맞는다.
function matchRoute(pattern, pathname) {
  if (!pattern) return false
  const trim = (s) => s.replace(/\/+$/, '')
  if (!pattern.includes('*')) return trim(pattern) === trim(pathname)

  const p = trim(pattern).split('/')
  const a = trim(pathname).split('/')
  for (let i = 0; i < p.length; i += 1) {
    if (p[i] === '**') return true // 여기부터 아래 전부
    if (p[i] === '*') continue
    if (p[i] !== a[i]) return false
  }
  return p.length === a.length
}

/**
 * 현재 화면 경로에 해당하는 스펙만 돌려준다. kb 참조는 기획안 내용으로 바꿔서 준다.
 * plan 을 주면 plans: 를 적은 스펙은 그 기획 건 것만 남긴다(데모끼리 같은 주소를 쓴다). 안 주면 전부. 건들([{ slug, repo }])을 주면 그 갈래 폴더도 함께 읽는다.
 * 기획 건 전용 스펙을 앞에 둔다 - 패널에서 그 건이 바꾼 곳이 develop 기획안 항목보다 먼저 보이게.
 */
export function specsForRoute(pathname, plan, 건들) {
  const 이건 = 건들?.find((건) => 건.slug === plan)
  const 이름 = 이건 ? 건이름들(이건) : [plan] // 프로젝트 폴더 스펙은 plans: 로 가린다. 합본이면 덮는 건 것도
  return loadAll(건들)
    .filter((spec) => !spec.guide) // 확인 순서 파일은 화면 스펙이 아니다
    .filter((spec) => pathname === null || matchRoute(spec.route, pathname))
    .filter((spec) => plan === undefined || !spec.plans || (spec._건 ? spec._건 === plan : spec.plans.some((p) => 이름.includes(p))))
    .sort((a, b) => Boolean(b.plans) - Boolean(a.plans))
    .map((spec) => ({
      ...spec,
      elements: (spec.elements ?? []).map((element) => ({
        ...element,
        kbItem: lookupKb(element.kb, spec.kb),
      })),
    }))
}

/** 이 워크트리가 plans.yaml 의 어느 기획 건인지({ slug, title, decisions, base }). 못 찾으면 null - plans: 를 적은 스펙은 안 보인다 */
export function planOf(repo) {
  if (!repo) return null
  const 같은곳 = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
  try {
    const plans = parse(fs.readFileSync(프로젝트('plans.yaml'), 'utf8')) ?? []
    const p = plans.find((p) => p.repo && 같은곳(p.repo, repo))
    return p
      ? {
          slug: p.slug,
          title: p.title,
          ...(p.covers && { covers: [].concat(p.covers).map(String) }),
          decisions: p.decisions,
          shared: p.shared,
          base: 기준of(p.repo),
        }
      : null
  } catch {
    return null
  }
}

const 알린결정 = new Set() // 읽지 못해 이미 알린 결정.md

/** 기획 건 결정.md 표 줄을 개정 이력으로([{ date, text }]). 정본은 기획 문서 저장소에 있고 kit 은 읽기만 한다. 날짜 칸이 '-' 인 줄과 '2026-09-10 (문서일)' 처럼 날짜 뒤에 꼬리가 붙은 줄도 넣는다 */
export function 결정of(file) {
  if (!file) return []
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((줄) => 줄.split('|').map((칸) => 칸.trim())) // | 날짜 | 메뉴 | 결정 | 왜 | 출처 |
      .filter((칸) => /^(\d{4}-\d{2}-\d{2}|-$)/.test(칸[1] ?? ''))
      .map((칸) => ({ date: 칸[1], text: 칸[3] }))
  } catch (err) {
    // 화면을 열 때마다 읽으니 같은 파일 경고는 한 번만
    if (!알린결정.has(file)) console.error(`⚠  결정.md 를 읽지 못했습니다(${file}): ${err.message}. 개정 이력이 비어 보입니다.`)
    알린결정.add(file)
    return []
  }
}

/**
 * 패널의 개정 이력. 개발팀에 넘긴 날(plans.yaml shared)부터만 쓴다 - 그날은 '최초안 전달' 한 줄이고
 * 그 뒤에 생긴 결정.md 줄만 붙는다. 넘기기 전 결정은 최초안에 들어 있다고 본다. 안 넘긴 건은 비어 있다
 */
export function 이력of(plan) {
  if (!plan?.shared) return []
  const 날 = plan.shared instanceof Date ? plan.shared.toISOString().slice(0, 10) : String(plan.shared)
  return [{ date: 날, text: '최초안 전달' }, ...결정of(plan.decisions).filter((h) => h.date > 날)]
}

/** 데모 갈래가 바탕으로 삼은 develop 커밋(갈라진 곳)과 날짜. 패널의 '기준 develop 10-06 (4dd64e0)'. 못 읽으면 null */
export function 기준of(repo) {
  const git = (...args) => {
    try {
      return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      return ''
    }
  }
  const sha = git('merge-base', 'HEAD', 'origin/develop') || git('merge-base', 'HEAD', 'develop')
  return sha ? { sha: sha.slice(0, 7), date: git('show', '-s', '--format=%cs', sha) } : null
}

/**
 * 화면정의서 폴더에 적어 둔 그 건의 확인 순서(guide: 파일). 화면별 체크리스트 꼴이다. 없으면 null. _file 은 패널에서 고칠 때 쓴다.
 * 합본(covers:)은 덮는 건마다 하나씩 { guides: [...] } 로 준다. 패널 머리 고르개로 건을 바꾼다
 */
export function guideOf(plan, 건들) {
  if (!plan) return null
  const 찾기 = (p) => {
    const doc = loadAll(건들).find((d) => d.guide && d.plans?.includes(p))
    return doc ? { ...doc.guide, _file: doc._file } : null
  }
  const covers = 건들.find((건) => 건.slug === plan)?.covers
  if (!covers) return 찾기(plan)
  const guides = [].concat(covers).map(찾기).filter(Boolean)
  return guides.length ? { guides } : null
}

// 패널에서 고칠 수 있는 칸. 항목(name~why), 화면 머리(title·intro), 확인 순서(do·see·before·cannot). 목록 칸은 한 줄에 하나
const 고칠칸 = new Set(['name', 'change', 'now', 'description', 'dev', 'why', 'title', 'intro', 'do', 'see', 'before', 'cannot'])
const 목록칸 = new Set(['dev', 'see', 'before', 'cannot'])

/**
 * 패널 [고치기]로 바꾼 글을 기획 건 화면정의서 YAML 에 쓴다. { file: 건폴더 기준 경로, at: 고칠 맵 경로, fields: { 칸: 새 값 }, was: { 칸: 열 때 값 } }
 * at 의 { id } · { n } 조각은 그 값을 가진 목록 칸을 찾는다(순서가 바뀌어도 맞게). 빈 값은 그 칸을 지운다.
 * 패널은 바꾼 칸만 보낸다. 그 칸이 패널을 연 뒤에 다른 곳(편집기 등)에서 바뀌었으면 덮어쓰지 않고 409.
 * 주석·순서·따옴표는 그대로 두고(yaml 문서 객체로 고친다) 여러 줄 글은 | 블록으로 쓴다. 기획 건 갈래 파일만 고친다(kit specs/ 는 피그마에서 뽑은 것)
 */
export function 고치기(건들, { file, at = [], fields = {}, was = {} }) {
  const 잘못 = (message) => Object.assign(new Error(message), { status: 400 })
  if (!/\.ya?ml$/.test(String(file))) throw 잘못('고칠 파일이 없습니다')
  const full = 건들
    .map(({ repo }) => [path.resolve(repo, 건폴더), path.resolve(repo, 건폴더, String(file))])
    .find(([폴더, f]) => f.startsWith(폴더 + path.sep) && fs.existsSync(f))?.[1]
  if (!full) throw 잘못(`이 건 화면정의서에서 ${file} 을 찾지 못했습니다`)

  const 원문 = fs.readFileSync(full, 'utf8')
  const crlf = 원문.includes('\r\n')
  const doc = parseDocument(원문.replace(/\r\n/g, '\n'))
  if (doc.errors.length) throw 잘못(`${file} 이 이미 깨져 있어 고치지 않았습니다: ${doc.errors[0].message}`)

  let 맵 = doc.contents
  for (const 조각 of at) {
    if (조각 && typeof 조각 === 'object') {
      const 목록 = 맵?.items ?? []
      맵 = 목록.find((m) => isMap(m) && Object.entries(조각).every(([k, v]) => String(m.get(k)) === String(v)))
    } else 맵 = 맵?.get?.(조각, true)
    if (!맵) throw 잘못('고칠 곳을 파일에서 찾지 못했습니다. 다른 곳에서 파일이 바뀌었으면 패널을 다시 열어 주세요')
  }
  if (!isMap(맵)) throw 잘못('고칠 곳이 항목이 아닙니다')

  for (const [칸, 값] of Object.entries(fields)) {
    if (!고칠칸.has(칸)) throw 잘못(`고칠 수 없는 칸입니다: ${칸}`)
    const 지금 = 맵.get(칸, true)
    if (JSON.stringify(지금?.toJSON?.() ?? 지금 ?? null) !== JSON.stringify(was[칸] ?? null))
      throw Object.assign(new Error('패널을 연 뒤에 이 칸이 파일에서 바뀌었습니다. 취소하고 다시 열어 주세요'), { status: 409 })
    // ' #' 뒤 글이 주석으로 읽힌 목록 줄은 새로 쓰면 그 글이 사라진다. 파일에서 그 줄을 따옴표로 감싸야 한다
    if (isSeq(지금) && (지금.comment || 지금.items.some((x) => x.comment || x.commentBefore)))
      throw 잘못(`${칸} 줄 중에 ' #' 뒤가 주석으로 읽혀 잘린 줄이 있어 고치지 않았습니다. YAML 에서 그 줄을 따옴표로 감싸 주세요`)
    if (목록칸.has(칸)) {
      const 줄 = [].concat(값 ?? []).map((s) => String(s).trim()).filter(Boolean)
      if (줄.length) 맵.set(칸, doc.createNode(줄))
      else 맵.delete(칸)
      continue
    }
    const 글 = String(값 ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '')
    if (!글) {
      맵.delete(칸)
      continue
    }
    if (칸 === 'change' && !['추가', '변경', '그대로'].includes(글)) throw 잘못('구분은 추가 · 변경 · 그대로 중 하나입니다')
    const 있던 = 맵.get(칸, true)
    const 블록 = 글.includes('\n') || (isScalar(있던) && 있던.type?.startsWith('BLOCK'))
    const 새 = isScalar(있던) ? 있던 : new Scalar('')
    새.value = 블록 ? `${글}\n` : 글 // | 블록은 끝 줄바꿈이 있어야 |- 로 바뀌지 않는다
    if (블록) 새.type = 'BLOCK_LITERAL'
    맵.set(칸, 새)
  }

  const 새글 = doc.toString({ lineWidth: 0, flowCollectionPadding: false })
  parse(새글) // 쓰기 전에 다시 읽혀야 한다. 깨진 파일을 남기지 않게
  fs.writeFileSync(full, crlf ? 새글.replace(/\n/g, '\r\n') : 새글)
}
