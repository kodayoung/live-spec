// 화면 코멘트를 어디에 남길지 고른다. 기본은 깃랩이고, .env 의 COMMENT_PROVIDER=github 이면 깃허브 이슈다.
// server.js 는 이 파일만 본다. 두 쪽이 같은 이름의 함수를 내보내므로 server.js 는 어느 쪽인지 몰라도 된다.
import { pick } from './env.js'
import * as gitlab from './gitlab.js'
import * as github from './github.js'

const name = (pick('COMMENT_PROVIDER') || 'gitlab').toLowerCase()
const chosen = name === 'github' ? github : name === 'gitlab' ? gitlab : null

// 프론트 갈래·커밋은 코멘트 서비스와 상관없이 같은 방식으로 읽는다
export { frontBranch, frontSha } from './gitlab.js'

export const ready = chosen ? (chosen === github ? github.ready : gitlab.gitlabReady) : false
export const kitReady = chosen ? chosen.kitReady : false
/** 화면에 보일 이름. 깃랩 · 깃허브 */
export const hostName = chosen === github ? github.hostName : '깃랩'
/** 개선 요청 저장소를 적는 .env 이름 (안내 문구용) */
export const kitEnv = chosen === github ? github.kitEnv : 'KIT_GITLAB_PROJECT'
export const EXPECTED = chosen === github ? github.EXPECTED : gitlab.EXPECTED
export const tokenEnv = chosen === github ? 'GITHUB_TOKEN' : 'GITLAB_TOKEN'

export const status = () =>
  chosen ? (chosen === github ? github.status() : gitlab.gitlabStatus()) : `코멘트가 꺼져 있습니다. COMMENT_PROVIDER 는 gitlab 또는 github 여야 합니다 (지금 값: ${name})`

const off = async () => {
  throw new Error('코멘트가 꺼져 있습니다')
}
export const whoami = chosen ? chosen.whoami : async () => null
export const listThreads = chosen?.listThreads ?? off
export const listUrl = chosen?.listUrl ?? (() => '')
export const addThread = chosen?.addThread ?? off
export const addKitRequest = chosen?.addKitRequest ?? off
export const reply = chosen?.reply ?? off
export const setResolved = chosen?.setResolved ?? off
export const upload = chosen?.upload ?? off
export const members = chosen?.members ?? off
