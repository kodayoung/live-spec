// .env 를 직접 읽는다. node --env-file 은 이미 있는 OS 환경변수를 덮지 않는데,
// PC 에 사용자 환경변수 GITLAB_TOKEN(다른 계정 것)이 있으면 .env 값이 조용히 무시된다.
// 그대로 두면 의도하지 않은 계정으로 이슈에 글이 써진다. 깃랩·깃허브 토큰 모두 같은 규칙을 쓴다.
import fs from 'node:fs'

function fromEnvFile(key) {
  try {
    const line = fs.readFileSync('.env', 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'))
    return line ? line[1].trim() : ''
  } catch {
    return ''
  }
}
export const pick = (key) => fromEnvFile(key) || process.env[key] || ''
