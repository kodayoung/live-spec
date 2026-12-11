// 기획안을 깃랩(기본) 또는 깃허브에서 받아온다. 어느 쪽인지는 .env 의 COMMENT_PROVIDER 를 따른다.
//
// 프론트가 사내 백엔드에 붙어 데이터를 받아오듯, 기획안도 한 곳에 두고 다들 거기서 받아간다.
// 그래야 기획안이 갱신될 때마다 동료가 파일을 다시 받지 않아도 된다.
//
// 받아온 것은 .cache/ 에 남겨 두고, 사내망 밖이거나 저장소가 답이 없으면 그걸로 버틴다.
import fs from 'node:fs'
import path from 'node:path'
import { pick } from './env.js'

const CACHE = path.resolve('.cache')
const CACHE_FILE = path.join(CACHE, 'kb-remote.json')
const 유효시간 = 5 * 60 * 1000 // 5분에 한 번만 물어본다

const 깃허브 = (pick('COMMENT_PROVIDER') || 'gitlab').toLowerCase() === 'github'

/** 저장소 한 곳의 폴더 목록·파일 받기. 깃랩과 깃허브가 같은 모양으로 답한다 */
function 깃랩창구() {
  const HOST = pick('GITLAB_URL').replace(/\/+$/, '')
  const TOKEN = pick('GITLAB_TOKEN')
  const PROJECT = pick('KB_GITLAB_PROJECT') || pick('GITLAB_PROJECT_ID')
  const 폴더 = pick('KB_GITLAB_PATH') || 'snapshots'
  const BRANCH = pick('KB_GITLAB_BRANCH') || 'main'
  const api = async (p) => {
    const res = await fetch(`${HOST}/api/v4/projects/${encodeURIComponent(PROJECT)}${p}`, {
      headers: { 'PRIVATE-TOKEN': TOKEN },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      throw Object.assign(new Error(`깃랩 ${res.status}: ${t.slice(0, 160)}`), { status: res.status })
    }
    return res
  }
  return {
    이름: '깃랩',
    ready: Boolean(HOST && TOKEN && PROJECT),
    폴더,
    어디: `${PROJECT} / ${폴더} (${BRANCH})`,
    권한안내: '토큰에 Repository: Read 권한이 필요합니다.',
    async 목록() {
      const list = await (
        await api(`/repository/tree?path=${encodeURIComponent(폴더)}&ref=${encodeURIComponent(BRANCH)}&per_page=100`)
      ).json()
      return (list ?? []).filter((f) => f.type === 'blob').map((f) => f.name)
    },
    async 받기(이름) {
      return (await api(`/repository/files/${encodeURIComponent(`${폴더}/${이름}`)}/raw?ref=${encodeURIComponent(BRANCH)}`)).text()
    },
  }
}

function 깃허브창구() {
  const WEB = (pick('GITHUB_URL') || 'https://github.com').replace(/\/+$/, '')
  const API = WEB === 'https://github.com' ? 'https://api.github.com' : `${WEB}/api/v3`
  const TOKEN = pick('GITHUB_TOKEN')
  const REPO = pick('KB_GITHUB_REPO') || pick('GITHUB_REPO') // owner/repo
  const 폴더 = pick('KB_GITHUB_PATH') || 'snapshots'
  const BRANCH = pick('KB_GITHUB_BRANCH') // 비우면 저장소 기본 가지
  const ref = BRANCH ? `?ref=${encodeURIComponent(BRANCH)}` : ''
  const 경로 = (p) => p.split('/').map(encodeURIComponent).join('/')
  const api = async (p, accept = 'application/vnd.github+json') => {
    const res = await fetch(`${API}/repos/${REPO}/contents/${경로(p)}${ref}`, {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      throw Object.assign(new Error(`깃허브 ${res.status}: ${t.slice(0, 160)}`), { status: res.status })
    }
    return res
  }
  return {
    이름: '깃허브',
    ready: Boolean(TOKEN && /^[\w.-]+\/[\w.-]+$/.test(REPO)),
    폴더,
    어디: `${REPO} / ${폴더} (${BRANCH || '기본 가지'})`,
    권한안내: '토큰에 이 저장소의 Contents: Read 권한이 필요합니다.',
    async 목록() {
      const list = await (await api(폴더)).json()
      return (Array.isArray(list) ? list : []).filter((f) => f.type === 'file').map((f) => f.name)
    },
    // raw 로 받으면 1MB 가 넘는 보관본도 받는다(JSON 으로 받으면 1MB 까지만 본문이 온다)
    async 받기(이름) {
      return (await api(`${폴더}/${이름}`, 'application/vnd.github.raw')).text()
    },
  }
}

const 창구 = 깃허브 ? 깃허브창구() : 깃랩창구()
const 폴더 = 창구.폴더

export const remoteReady = 창구.ready

let 마지막확인 = 0
let 마지막결과 = null

function 캐시읽기() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'))
  } catch {
    return null
  }
}

/**
 * 저장소에 올려둔 기획안 보관본 중 가장 최근 것을 받아온다.
 * 실패하면 마지막으로 받아둔 것을 그대로 쓴다 (사내망 밖에서도 보이게).
 */
export async function fetchRemoteKb() {
  if (!remoteReady) return null
  if (마지막결과 && Date.now() - 마지막확인 < 유효시간) return 마지막결과

  try {
    const 파일들 = (await 창구.목록()).filter((name) => name.endsWith('.json')).sort()
    if (!파일들.length) throw new Error(`${폴더}/ 에 보관본이 없습니다`)

    const 최신 = 파일들.at(-1) // 파일명이 날짜라 이름순 = 시간순
    const 캐시 = 캐시읽기()
    if (캐시?.file === 최신) {
      마지막결과 = 캐시
      마지막확인 = Date.now()
      return 캐시
    }

    const raw = await 창구.받기(최신)
    const snap = JSON.parse(raw)
    const 결과 = { file: 최신, at: new Date().toISOString(), snapshot: snap }

    fs.mkdirSync(CACHE, { recursive: true })
    fs.writeFileSync(CACHE_FILE, JSON.stringify(결과), 'utf8')
    마지막결과 = 결과
    마지막확인 = Date.now()
    console.log(`기획안을 ${창구.이름}에서 받아왔습니다: ${폴더}/${최신}`)
    return 결과
  } catch (err) {
    마지막확인 = Date.now() // 계속 두드리지 않는다
    const 캐시 = 캐시읽기()
    if (캐시) {
      if (!마지막결과) console.warn(`⚠  ${창구.이름}에서 기획안을 못 받아 마지막에 받아둔 것을 씁니다 (${캐시.file})`)
      마지막결과 = 캐시
      return 캐시
    }
    console.error(`⚠  기획안을 ${창구.이름}에서 받지 못했습니다: ${err.message}`)
    if (err.status === 403) {
      console.error(`   ${창구.권한안내}`)
    }
    return null
  }
}

export function remoteStatus() {
  if (!remoteReady) return null
  return `기획안 받아올 곳 (${창구.이름}): ${창구.어디}`
}
