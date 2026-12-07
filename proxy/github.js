// 깃허브 화면 코멘트. proxy/gitlab.js 와 같은 일을 깃허브 이슈로 한다. 토큰은 여기(서버)에만 있고 브라우저로 내려보내지 않는다.
// 코멘트 하나가 이슈 하나가 되고, 메뉴 라벨(메뉴::대시보드 등)로 걸러 본다.
// 이슈 본문 모양(내용·위치·참고사항, 숨은 꼬리표)은 gitlab.js 의 것을 그대로 가져다 써서, 두 곳의 이슈를 같은 코드가 읽는다.
import { pick } from './env.js'
import { toThread, 본문짓기, LABEL } from './gitlab.js'

const WEB = (pick('GITHUB_URL') || 'https://github.com').replace(/\/+$/, '')
// 깃허브.com 은 api.github.com, 사내 설치형(GitHub Enterprise Server)은 <주소>/api/v3
const API = WEB === 'https://github.com' ? 'https://api.github.com' : `${WEB}/api/v3`
const TOKEN = pick('GITHUB_TOKEN')
const REPO = pick('GITHUB_REPO') // owner/repo
const LABELS = pick('GITHUB_LABELS').split(',').map((s) => s.trim()).filter(Boolean)
// 화면 캡처를 올려 둘 가지. 코드 가지와 섞이지 않게 기본 가지에서 갈라지지 않은 빈 가지를 만든다
const CAPTURE_BRANCH = pick('GITHUB_CAPTURE_BRANCH') || 'live-spec-captures'
// 이 폴더 이름은 gitlab.js 의 캡처 정규식과 맞물려 있다. 바꾸면 안 된다
const CAPTURE_DIR = 'live-spec-captures'

const repoOk = /^[\w.-]+\/[\w.-]+$/.test(REPO)
export const ready = Boolean(TOKEN && repoOk)
const KIT_REPO = pick('KIT_GITHUB_REPO')
export const kitReady = Boolean(ready && /^[\w.-]+\/[\w.-]+$/.test(KIT_REPO))
export const kitEnv = 'KIT_GITHUB_REPO'
export const hostName = '깃허브'
export const EXPECTED = pick('GITHUB_EXPECTED_USER')

export function status() {
  if (!TOKEN) return '깃허브 코멘트가 꺼져 있습니다. .env에 GITHUB_TOKEN을 넣어 주세요'
  if (!REPO) return '깃허브 코멘트가 꺼져 있습니다. .env에 GITHUB_REPO(owner/repo)를 넣어 주세요'
  if (!repoOk) return '깃허브 코멘트가 꺼져 있습니다. GITHUB_REPO 는 owner/repo 모양이어야 합니다'
  return `깃허브 코멘트: ${WEB} · 저장소 ${REPO}`
}

const api = async (path, init = {}, repo = REPO) => {
  const res = await fetch(`${API}/repos/${repo}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // 토큰이 메시지에 섞여 나가지 않게 본문만 짧게 옮긴다
    throw Object.assign(new Error(`깃허브 응답 ${res.status}: ${text.slice(0, 300)}`), { status: res.status })
  }
  return res.status === 204 ? null : res.json()
}

// 깃허브 이슈를 gitlab.js 의 toThread 가 읽는 모양으로 바꾼다
const asIssue = (it) => ({
  iid: it.number,
  description: it.body ?? '',
  state: it.state === 'closed' ? 'closed' : 'opened',
  closed_by: it.closed_by ? { name: it.closed_by.login } : null,
  web_url: it.html_url,
  author: { name: it.user?.login },
  created_at: it.created_at,
  labels: (it.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name)),
})
const asNote = (c) => ({ system: false, author: { name: c.user?.login }, created_at: c.created_at, body: c.body ?? '' })

const labelsOf = (menu) => [LABEL, `메뉴::${menu}`, ...LABELS]

/** 깃허브에서 이 메뉴의 화면 코멘트만 걸러 보는 주소 */
export const listUrl = (menu) =>
  `${WEB}/${REPO}/issues?q=${encodeURIComponent(`is:issue ${labelsOf(menu).map((l) => `label:"${l}"`).join(' ')}`)}`

const notesCache = new Map() // number → { updated, notes }
/** 한 메뉴의 화면 코멘트 이슈들. 열린 것 최근 100건 + 닫힌 것 최근 30건 (깃랩 쪽과 같다) */
export async function listThreads(menu) {
  const q = `/issues?labels=${encodeURIComponent(labelsOf(menu).join(','))}&sort=updated&direction=desc`
  const [opened, closed] = await Promise.all([api(`${q}&state=open&per_page=100`), api(`${q}&state=closed&per_page=30`)])
  // 이 목록에는 풀 리퀘스트도 섞여 나온다
  const issues = [...(opened ?? []), ...(closed ?? [])].filter((it) => !it.pull_request)
  return Promise.all(
    issues.map(async (it) => {
      let c = notesCache.get(it.number)
      if (!c || c.updated !== it.updated_at) {
        try {
          const comments = it.comments ? await api(`/issues/${it.number}/comments?per_page=100`) : []
          c = { updated: it.updated_at, notes: comments.map(asNote) }
          notesCache.set(it.number, c)
        } catch {
          // 답글을 못 읽어도 코멘트는 보인다. 저장하지 않으니 다음 주기에 다시 읽는다
          c = { notes: c?.notes ?? [] }
        }
      }
      return toThread(asIssue(it), c.notes)
    }),
  )
}

let 경고함 = false
/** 실제로 등록된 글의 작성자를 보고 계정이 맞는지 알린다. 한 번만 경고한다. */
function warnIfNotMe(made) {
  const who = made?.user?.login
  if (!who || 경고함) return
  경고함 = true
  if (!EXPECTED || who.toLowerCase() === EXPECTED.toLowerCase()) console.log(`깃허브 작성자 확인: @${who}`)
  else {
    console.warn(`
⚠  코멘트가 @${who} 계정으로 등록됐습니다. 기대한 계정은 @${EXPECTED} 입니다.`)
    console.warn(`   .env 의 GITHUB_TOKEN 을 확인하세요. (이 PC 사용자 환경변수에 다른 토큰이 있습니다)
`)
  }
}

// 라벨을 붙일 권한(Triage 이상)이 없으면 깃허브가 라벨을 말없이 버린다. 그러면 목록에서 바로 사라지므로 알린다
const 라벨확인 = (made) => {
  if (!asIssue(made).labels.includes(LABEL)) {
    const msg = `이슈는 만들었지만 라벨이 붙지 않았습니다. 이 저장소에서 Triage 이상 권한이 있어야 합니다. 다시 등록하지 마세요 (이슈 #${made?.number})`
    throw Object.assign(new Error(msg), { status: 403, created: true })
  }
}

/** 새 코멘트 = 새 이슈. 없는 라벨은 깃허브가 만들어 준다(쓰기 권한이 있을 때) */
export async function addThread(menu, title, tags, body, 곁) {
  const made = await api('/issues', {
    method: 'POST',
    body: JSON.stringify({ title, body: 본문짓기(body, tags, 곁), labels: labelsOf(menu) }),
  })
  warnIfNotMe(made)
  라벨확인(made)
  return made
}

/** 기획 도구 개선 요청 = 도구 저장소에 새 이슈 */
export async function addKitRequest(title, description) {
  const made = await api('/issues', { method: 'POST', body: JSON.stringify({ title, body: description, labels: ['개선요청'] }) }, KIT_REPO).catch((err) => {
    if (err.status === 403 || err.status === 404) err.message = `토큰으로 ${KIT_REPO} 에 이슈를 만들 수 없습니다. 토큰의 Repository access 에 이 저장소를 더해 주세요`
    throw err
  })
  warnIfNotMe(made)
  return { iid: made.number, url: made.html_url }
}

// 화면 코멘트 이슈만 건드린다. 번호만 바꿔 보내면 다른 이슈나 풀 리퀘스트도 닫거나 댓글을 달 수 있기 때문이다.
async function 코멘트이슈만(number) {
  const it = await api(`/issues/${number}`)
  if (it.pull_request || !asIssue(it).labels.includes(LABEL)) {
    throw Object.assign(new Error(`#${number} 이슈는 화면 코멘트가 아닙니다`), { status: 400 })
  }
}

/** 답글. 다듬기 = 본문을 고치는 함수(캡처 붙이기). 이슈를 확인한 뒤에 부른다. 엉뚱한 번호면 첨부부터 올라가 주인 없이 남으니까 */
export async function reply(number, body, 다듬기 = async (text) => text) {
  await 코멘트이슈만(number)
  return api(`/issues/${number}/comments`, { method: 'POST', body: JSON.stringify({ body: await 다듬기(body) }) })
}

/** 해결 = 이슈 닫기, 되돌리기 = 다시 열기 */
export async function setResolved(number, resolved) {
  await 코멘트이슈만(number)
  return api(`/issues/${number}`, {
    method: 'PATCH',
    body: JSON.stringify(resolved ? { state: 'closed', state_reason: 'completed' } : { state: 'open', state_reason: 'reopened' }),
  })
}

/** @멘션 자동완성용. 이 저장소에서 이슈를 맡을 수 있는 사용자 */
export async function members(query = '') {
  const list = await api('/assignees?per_page=100')
  const q = query.toLowerCase()
  return (list ?? []).filter((u) => !q || u.login.toLowerCase().includes(q)).map((u) => ({ username: u.login, name: u.login }))
}

/** 지금 토큰이 누구 것인지 확인한다. 엉뚱한 계정으로 글이 써지는 걸 막으려는 것. */
export async function whoami() {
  if (!TOKEN) return null
  try {
    const res = await fetch(`${API}/user`, { headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json' } })
    if (res.status === 403) return { scoped: true }
    if (!res.ok) return { error: `인증 실패 ${res.status}` }
    const u = await res.json()
    return { name: u.name || u.login, username: u.login }
  } catch (err) {
    return { error: err.message }
  }
}

// ── 화면 캡처 ─────────────────────────────────────────────
// 깃랩과 달리 깃허브 API 는 이슈에 파일을 첨부하는 길이 없다(웹 화면의 끌어다 놓기만 된다).
// 그래서 저장소의 전용 가지(GITHUB_CAPTURE_BRANCH, 기본 live-spec-captures)에 PNG 를 커밋하고
// 그 파일 링크(?raw=true)를 본문 끝에 마크다운 그림으로 붙인다.
// 이 가지는 기본 가지와 이어지지 않는 빈 가지라서 코드 이력이나 PR 에는 끼어들지 않는다.
// 공개 저장소면 캡처도 누구나 볼 수 있고, 비공개 저장소면 저장소 권한이 있는 사람만 본다.
let 가지준비 = null
async function ensureCaptureBranch() {
  const branch = encodeURIComponent(CAPTURE_BRANCH).replace(/%2F/g, '/')
  try {
    await api(`/git/ref/heads/${branch}`)
    return
  } catch (err) {
    if (err.status !== 404) throw err
  }
  const blob = await api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: 'live-spec 화면 캡처 보관용 가지입니다.\n', encoding: 'utf-8' }) })
  const tree = await api('/git/trees', { method: 'POST', body: JSON.stringify({ tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: blob.sha }] }) })
  const commit = await api('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'live-spec 캡처 보관용 가지', tree: tree.sha, parents: [] }) })
  try {
    await api('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${CAPTURE_BRANCH}`, sha: commit.sha }) })
  } catch (err) {
    if (err.status !== 422) throw err // 422 = 그 사이 다른 쪽이 먼저 만들었다
  }
}

/** 화면 캡처(data URL)를 캡처 가지에 커밋하고, 본문 끝에 붙일 마크다운을 돌려준다 */
export async function upload(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
  if (!m) throw Object.assign(new Error('캡처 형식이 올바르지 않습니다'), { status: 400 })
  if (Buffer.from(m[1], 'base64').length > 4e6) throw Object.assign(new Error('캡처가 너무 큽니다'), { status: 400 })
  가지준비 ??= ensureCaptureBranch().catch((err) => {
    가지준비 = null
    throw err
  })
  await 가지준비
  const name = `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.png`
  const path = `${CAPTURE_DIR}/${name}`
  try {
    await api(`/contents/${path}`, {
      method: 'PUT',
      body: JSON.stringify({ message: `화면 캡처 ${name}`, content: m[1], branch: CAPTURE_BRANCH }),
    })
  } catch (err) {
    throw Object.assign(new Error(`깃허브에 캡처를 올리지 못했습니다 (${err.status ?? err.message})`), { status: err.status })
  }
  const ref = encodeURIComponent(CAPTURE_BRANCH).replace(/%2F/g, '/')
  return `![캡처](${WEB}/${REPO}/blob/${ref}/${path}?raw=true)`
}
