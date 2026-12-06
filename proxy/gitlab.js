// 깃랩 화면 코멘트. 토큰은 여기(서버)에만 있고 브라우저로 절대 내려보내지 않는다.
// 코멘트 하나가 이슈 하나가 되고, 메뉴 라벨(메뉴::대시보드 등)로 걸러 본다.
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

// .env 를 직접 읽는다. node --env-file 은 이미 있는 OS 환경변수를 덮지 않는데,
// PC 에 사용자 환경변수 GITLAB_TOKEN(다른 계정 것)이 있으면 .env 값이 조용히 무시된다.
// 그대로 두면 의도하지 않은 계정으로 깃랩에 글이 써진다.
function fromEnvFile(key) {
  try {
    const line = fs.readFileSync('.env', 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'))
    return line ? line[1].trim() : ''
  } catch {
    return ''
  }
}
const pick = (key) => fromEnvFile(key) || process.env[key] || ''

const HOST = pick('GITLAB_URL').replace(/\/+$/, '')
const TOKEN = pick('GITLAB_TOKEN')
const PROJECT = pick('GITLAB_PROJECT_ID')
// 코멘트 이슈에 늘 함께 붙일 라벨(예: 제품::내제품). 쉼표로 여러 개. 공유 링크는 bundle.js 가 같은 값을 넘긴다
const LABELS = pick('GITLAB_LABELS').split(',').map((s) => s.trim()).filter(Boolean)
// 프론트 갈래는 .env 보다 실행할 때 준 값이 먼저다. server.js 의 PLAN 과 같은 값을 써야 패널 머리와 코멘트 꼬리표의 브랜치가 지금 띄운 화면과 맞는다.
// (npm run dev 는 --env-file 로 .env 를 읽되 이미 있는 값은 덮지 않으므로, 따로 주지 않으면 .env 값이 들어온다)
const FRONT_REPO = process.env.FRONT_REPO ?? ''

export const gitlabReady = Boolean(HOST && TOKEN && PROJECT)
// 기획 도구 개선 요청을 남길 도구 저장소. 비우면 왼쪽 아래 개선 요청 버튼이 안 뜬다
const KIT_PROJECT = pick('KIT_GITLAB_PROJECT')
export const kitReady = Boolean(gitlabReady && KIT_PROJECT)

export function gitlabStatus() {
  if (!HOST) return '깃랩 코멘트가 꺼져 있습니다. .env에 GITLAB_URL을 넣어 주세요'
  if (!TOKEN) return '깃랩 코멘트가 꺼져 있습니다. .env에 GITLAB_TOKEN을 넣어 주세요'
  if (!PROJECT) return '깃랩 코멘트가 꺼져 있습니다. .env에 GITLAB_PROJECT_ID를 넣어 주세요'
  return `깃랩 코멘트: ${HOST} · 프로젝트 ${PROJECT}`
}

const api = async (path, init = {}, project = PROJECT) => {
  const res = await fetch(`${HOST}/api/v4/projects/${encodeURIComponent(project)}${path}`, {
    ...init,
    headers: { 'PRIVATE-TOKEN': TOKEN, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // 토큰이 메시지에 섞여 나가지 않게 본문만 짧게 옮긴다
    throw Object.assign(new Error(`깃랩 응답 ${res.status}: ${text.slice(0, 300)}`), { status: res.status })
  }
  return res.status === 204 ? null : res.json()
}

/** 지금 프론트 레포가 체크아웃한 브랜치. 코멘트에 어느 갈래를 보고 쓴 건지 박아둔다. */
export async function frontBranch() {
  if (!FRONT_REPO) return null
  try {
    const { stdout } = await run('git', ['-C', FRONT_REPO, 'rev-parse', '--abbrev-ref', 'HEAD'])
    return stdout.trim() || null
  } catch {
    return null
  }
}

/**
 * 지금 프론트 커밋. 추적 중인 파일에 커밋 안 한 변경이 있으면 -dirty 가 붙는다. 같은 화면을 다시 띄우는 기준이 된다.
 * describe --dirty 는 프론트 레포에 index.lock 을 잡으므로 쓰지 않는다. status 도 잠금 없이 돈다.
 */
export async function frontSha() {
  if (!FRONT_REPO) return null
  try {
    const sha = (await run('git', ['-C', FRONT_REPO, 'rev-parse', '--short', 'HEAD'])).stdout.trim()
    if (!sha) return null
    const { stdout } = await run('git', ['-C', FRONT_REPO, 'status', '--porcelain', '--untracked-files=no'], {
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    })
    return stdout.trim() ? `${sha}-dirty` : sha
  } catch {
    return null
  }
}

// ── 코멘트 하나 = 깃랩 이슈 하나. 메뉴 라벨로 걸러 보고, 해결은 이슈를 닫는다.
// 여기부터 "여기까지" 는 proxy/gitlab.js 와 overlay/gitlab-browser.js 에서 글자 하나까지 같아야 한다.
// 다르면 링크에서 단 코멘트를 도구가 못 읽고, 그 반대도 마찬가지다.
const LABEL = '화면코멘트'
const labelsOf = (menu) => [LABEL, `메뉴::${menu}`, ...LABELS].join(',')
// 이슈 설명 첫 줄의 꼬리표. route 는 단 화면 주소, at 은 스펙에 없는 자리를 다시 찾아갈 위치,
// mock 은 그 화면에서 실제로 답한 목업 경우(실제 서버가 아니라 시뮬레이션을 보고 쓴 의견이라는 표시)다.
const tagLine = ({ specId, route, branch, sha, mock, at }) =>
  [
    `[spec:${specId}]`,
    route && `[route:${route}]`,
    branch && `[branch:${branch}]`,
    sha && `[sha:${sha}]`,
    mock?.length && `[mock:${mock.map((m) => String(m).replace(/[[\];]/g, '').replace(/\s+/g, ' ').trim()).join('; ')}]`,
    at && `[at:${JSON.stringify(at)}]`,
  ]
    .filter(Boolean)
    .join(' ')
// 본문 끝에 붙인 화면 캡처(![..](/uploads/..))는 떼어 image(절대 주소)로 둔다. 패널에는 글만 보이고 캡처는 링크로 연다
const 캡처 = /\s*!\[[^\]\n]*\]\((\/[^)\s]*uploads\/[^)\s]+)\)\s*$/
// 이슈 본문은 기획안을 보고 남긴 질문·의견 틀(내용 · 위치 · 참고사항)로 쓴다. 칸과 목록 모양은 QA 이슈 양식을 따랐다.
// 도구가 읽는 꼬리표는 깃랩 화면에 안 보이게 맨 끝 HTML 주석에 둔다. 예전 이슈는 꼬리표가 첫 줄에 있다.
// 글: 코멘트 글(끝에 캡처가 붙어 올 수 있다) · 곁: { screen 화면 이름, item 항목 이름, link 그 화면 공유 링크 }
const 꼬리표머리 = '<!-- 기획 도구 꼬리표 '
const 본문짓기 = (글, tags, { screen, item, link } = {}) => {
  const m = 글.match(캡처)
  return [
    '## 내용',
    '',
    m ? 글.slice(0, m.index).trim() : 글,
    '',
    '## 위치',
    '',
    ...(screen ? [`* 화면 : ${screen}`] : []),
    `* 항목 : ${item || tags.specId}`,
    ...(link ? [`* 링크 : ${link}`] : []),
    ...(tags.branch ? [`* 갈래/버전 : ${tags.branch}${tags.sha ? ` (${tags.sha})` : ''}`] : []),
    ...(tags.mock?.length ? [`* 목업 : ${tags.mock.join(', ')}`] : []),
    ...(m ? ['', '## 참고사항', '', '* 화면 캡처', `  ${m[0].trim()}`] : []),
    '',
    `${꼬리표머리}${tagLine(tags)} -->`,
  ].join('\n')
}
const 꼬리표줄 = (d) => (d.includes(꼬리표머리) ? d.slice(d.indexOf(꼬리표머리) + 꼬리표머리.length).split(' -->', 1)[0] : d.split('\n', 1)[0])
// 패널에 보일 글. 새 틀이면 '내용' 칸에 캡처를 다시 붙여 준다(noteOf 가 떼어 image 로). 예전 이슈면 꼬리표 첫 줄만 뗀다.
// '증상 … 재현방법' 은 잠깐(10-27) 쓴 QA 틀 그대로의 칸 이름이다
const strip = (d) => {
  if (!d.includes(꼬리표머리)) return d.replace(/^\[spec:.*/, '').trim()
  const 글 = (d.match(/(?:^|\n)## (?:내용|증상)\n([\s\S]*?)\n## (?:위치|재현방법)\n/) ?? [])[1]?.trim() ?? ''
  const 그림 = d.match(/!\[[^\]\n]*\]\(\/[^)\s]*uploads\/[^)\s]+\)/)
  return 그림 ? `${글}\n\n${그림[0]}` : 글
}
const tagOf = (body, key) => (꼬리표줄(body).match(new RegExp(`\\[${key}:([^\\]]+)\\]`)) ?? [])[1] ?? null
const atOf = (body) => {
  const m = 꼬리표줄(body).match(/\[at:(\{.*\})\]/)
  try {
    return m ? JSON.parse(m[1]) : null
  } catch {
    return null
  }
}
const noteOf = (author, at, body) => {
  const m = body.match(캡처)
  return {
    author,
    at,
    body: m ? body.slice(0, m.index).trim() : body,
    image: m ? `${HOST}${m[1].startsWith('/uploads/') ? `/${PROJECT}` : ''}${m[1]}` : null,
  }
}
const toThread = (issue, notes) => {
  const d = issue.description ?? ''
  return {
    id: String(issue.iid),
    specId: tagOf(d, 'spec'),
    route: tagOf(d, 'route'),
    branch: tagOf(d, 'branch'),
    sha: tagOf(d, 'sha'),
    mock: tagOf(d, 'mock')?.split('; ') ?? [],
    at: atOf(d),
    resolved: issue.state === 'closed',
    closedBy: issue.closed_by?.name ?? null,
    url: issue.web_url,
    notes: [
      noteOf(issue.author?.name ?? '?', issue.created_at, strip(d)),
      ...notes.filter((n) => !n.system).map((n) => noteOf(n.author?.name ?? '?', n.created_at, n.body.trim())),
    ],
  }
}
// Reporter 보다 낮은 권한(Guest)이 만들면 깃랩이 라벨을 말없이 버린다. 그러면 목록에서 바로 사라지므로 알린다
const 라벨확인 = (made) => {
  if (!made?.labels?.includes(LABEL)) {
    const msg = `이슈는 만들었지만 라벨이 붙지 않았습니다. 이 프로젝트에서 Reporter 이상 권한이 있어야 합니다. 다시 등록하지 마세요 (이슈 #${made?.iid})`
    throw Object.assign(new Error(msg), { status: 403, created: true }) // created: 이슈는 생겼다. 담아 둔 코멘트를 다시 올리지 않게
  }
}
/** 깃랩에서 이 메뉴의 화면 코멘트만 걸러 보는 주소 */
const listUrl = (menu) =>
  `${HOST}/${PROJECT}/-/issues?state=all&${labelsOf(menu)
    .split(',')
    .map((l) => `label_name[]=${encodeURIComponent(l)}`)
    .join('&')}`
// 답글은 이슈가 바뀌었을 때만 다시 읽는다. 화면이 5초마다 코멘트를 새로 불러오기 때문이다.
const notesCache = new Map() // iid → { updated, notes }
/** 한 메뉴의 화면 코멘트 이슈들. 열린 것 최근 100건 + 닫힌 것 최근 30건. 넘치면 페이지 넘김을 붙인다 */
async function listThreads(menu) {
  const q = `/issues?labels=${encodeURIComponent(labelsOf(menu))}&order_by=updated_at`
  const [opened, closed] = await Promise.all([api(`${q}&state=opened&per_page=100`), api(`${q}&state=closed&per_page=30`)])
  return Promise.all(
    [...(opened ?? []), ...(closed ?? [])].map(async (it) => {
      let c = notesCache.get(it.iid)
      if (!c || c.updated !== it.updated_at) {
        try {
          const notes = it.user_notes_count ? await api(`/issues/${it.iid}/notes?sort=asc&per_page=100`) : []
          c = { updated: it.updated_at, notes }
          notesCache.set(it.iid, c)
        } catch {
          // 답글을 못 읽어도 코멘트는 보인다. 저장하지 않으니 다음 주기에 다시 읽는다
          c = { notes: c?.notes ?? [] }
        }
      }
      return toThread(it, c.notes)
    }),
  )
}
// ── 여기까지

export { listThreads, listUrl }

// 화면 코멘트 이슈만 건드린다. 번호만 바꿔 보내면 기능정의 같은 다른 이슈도 닫거나 댓글을 달 수 있기 때문이다.
async function 코멘트이슈만(iid) {
  const it = await api(`/issues/${iid}`)
  if (!it?.labels?.includes(LABEL)) throw Object.assign(new Error(`#${iid} 이슈는 화면 코멘트가 아닙니다`), { status: 400 })
}

/** 새 코멘트 = 새 이슈. tags: { specId, route, branch, sha, mock, at } · 곁: 본문짓기 참고 */
export async function addThread(menu, title, tags, body, 곁) {
  const made = await api('/issues', {
    method: 'POST',
    body: JSON.stringify({ title, description: 본문짓기(body, tags, 곁), labels: labelsOf(menu) }),
  })
  warnIfNotMe(made)
  라벨확인(made)
  return made
}

/** 기획 도구 개선 요청 = 도구 저장소에 새 이슈. Guest 면 깃랩이 라벨을 떼지만 이슈는 남으니 라벨은 확인하지 않는다 */
export async function addKitRequest(title, description) {
  const made = await api('/issues', { method: 'POST', body: JSON.stringify({ title, description, labels: '개선요청' }) }, KIT_PROJECT).catch((err) => {
    // 프로젝트 한정 토큰은 코멘트 프로젝트만 골라 발급했으면 여기서 막힌다
    if (err.status === 403 || err.status === 404) err.message = `토큰으로 ${KIT_PROJECT} 에 이슈를 만들 수 없습니다. 토큰 Project access 에 이 프로젝트를 더해 주세요`
    throw err
  })
  warnIfNotMe(made)
  return { iid: made.iid, url: made.web_url }
}

/** 답글. 다듬기 = 본문을 고치는 함수(캡처 붙이기). 이슈를 확인한 뒤에 부른다. 엉뚱한 번호면 첨부부터 올라가 주인 없이 남으니까 */
export async function reply(iid, body, 다듬기 = async (text) => text) {
  await 코멘트이슈만(iid)
  return api(`/issues/${iid}/notes`, { method: 'POST', body: JSON.stringify({ body: await 다듬기(body) }) })
}

/** 화면 캡처(data URL)를 프로젝트 첨부로 올리고, 본문 끝에 붙일 마크다운을 돌려준다 */
export async function upload(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
  if (!m) throw Object.assign(new Error('캡처 형식이 올바르지 않습니다'), { status: 400 })
  const buf = Buffer.from(m[1], 'base64')
  if (buf.length > 4e6) throw Object.assign(new Error('캡처가 너무 큽니다'), { status: 400 })
  const form = new FormData()
  form.append('file', new Blob([buf], { type: 'image/png' }), 'capture.png')
  const res = await fetch(`${HOST}/api/v4/projects/${encodeURIComponent(PROJECT)}/uploads`, {
    method: 'POST',
    headers: { 'PRIVATE-TOKEN': TOKEN },
    body: form,
  })
  if (!res.ok) throw Object.assign(new Error(`깃랩에 캡처를 올리지 못했습니다 (${res.status})`), { status: res.status })
  return (await res.json()).markdown
}

/** 해결 = 이슈 닫기, 되돌리기 = 다시 열기 */
export async function setResolved(iid, resolved) {
  await 코멘트이슈만(iid)
  return api(`/issues/${iid}`, { method: 'PUT', body: JSON.stringify({ state_event: resolved ? 'close' : 'reopen' }) })
}

/** @멘션 자동완성용 프로젝트 멤버 */
export async function members(query = '') {
  const list = await api(`/members/all?per_page=50${query ? `&query=${encodeURIComponent(query)}` : ''}`)
  return (list ?? []).map((m) => ({ username: m.username, name: m.name }))
}

/**
 * 지금 토큰이 누구 것인지 확인한다. 엉뚱한 계정으로 글이 써지는 걸 막으려는 것.
 * 프로젝트 한정(fine-grained) 토큰은 /user 를 못 읽으므로, 못 읽는 것 자체는 정상이다.
 * 그 경우엔 글을 쓸 때 작성자를 보고 판단한다(아래 warnIfNotMe).
 */
export async function whoami() {
  if (!HOST || !TOKEN) return null
  try {
    const res = await fetch(`${HOST}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': TOKEN } })
    if (res.status === 403) return { scoped: true } // 프로젝트 한정 토큰
    if (!res.ok) return { error: `인증 실패 ${res.status}` }
    const u = await res.json()
    return { name: u.name, username: u.username }
  } catch (err) {
    return { error: err.message }
  }
}

export const EXPECTED = pick('GITLAB_EXPECTED_USER') // 비워 두면 확인하지 않는다. server.js 의 시작 확인도 이 값을 쓴다
let 경고함 = false

/** 실제로 등록된 글의 작성자를 보고 계정이 맞는지 알린다. 한 번만 경고한다. */
function warnIfNotMe(note) {
  const who = note?.author?.username ?? note?.notes?.[0]?.author?.username
  if (!who || 경고함) return
  경고함 = true
  if (!EXPECTED || who === EXPECTED) console.log(`깃랩 작성자 확인: @${who}`)
  else {
    console.warn(`
⚠  코멘트가 @${who} 계정으로 등록됐습니다. 기대한 계정은 @${EXPECTED} 입니다.`)
    console.warn(`   .env 의 GITLAB_TOKEN 을 확인하세요. (이 PC 사용자 환경변수에 다른 토큰이 있습니다)
`)
  }
}
