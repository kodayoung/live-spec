// 깃허브 코멘트 점검.  실행: npm run check:github
//   진짜 깃허브에는 아무것도 만들지 않는다. scripts/mock-github.js 가 흉내 내는 API 를 상대로
//   등록·목록·답글·해결·캡처·권한 문제를 돌려 보고, 깃랩이 기본값인지도 본다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { startMockGithub } from './mock-github.js'

const root = path.resolve(import.meta.dirname, '..')
const mock = await startMockGithub()
// 저장소의 .env 가 환경변수를 덮어쓰지 않도록, .env 가 없는 빈 폴더에서 돌린다
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'live-spec-')))
Object.assign(process.env, { COMMENT_PROVIDER: 'github', GITHUB_URL: mock.url, GITHUB_TOKEN: 'test', GITHUB_REPO: 'me/demo', GITHUB_EXPECTED_USER: 'tester', KIT_GITHUB_REPO: 'me/kit' })
const c = await import(`${root}/proxy/comments.js`)

assert.equal(c.ready, true)
assert.equal(c.hostName, '깃허브')
assert.match(c.status(), /깃허브 코멘트: .* 저장소 me\/demo/)
assert.deepEqual(await c.whoami(), { name: 'Test User', username: 'tester' })

// 등록: 라벨(화면코멘트, 메뉴::…)이 붙고 본문에 꼬리표가 숨어 든다
await c.addThread('대시보드', '[대시보드] 로그인 버튼', { specId: 'login-btn', route: '/login', branch: 'main', sha: 'abc1234', mock: [], at: { css: '#app > button' } }, '버튼이 눌리지 않아요', { screen: '로그인', item: '로그인 버튼', link: '' })
assert.deepEqual(mock.state.issues[0].labels.map((l) => l.name), ['화면코멘트', '메뉴::대시보드'])
assert.match(mock.state.issues[0].body, /^## 내용\n\n버튼이 눌리지 않아요/)
assert.match(mock.state.issues[0].body, /<!-- 기획 도구 꼬리표 \[spec:login-btn\] \[route:\/login\]/)
console.log('통과  등록')

// 캡처: 첫 업로드가 빈 가지를 만들고 그 가지에 파일을 올린다. 본문 끝의 그림은 목록에서 image 로 돌아온다
const png = `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}`
const md = await c.upload(png)
assert.match(md, /^!\[캡처\]\(http:\/\/127\.0\.0\.1:\d+\/me\/demo\/blob\/live-spec-captures\/live-spec-captures\/[\w-]+\.png\?raw=true\)$/)
assert.ok(mock.state.refs.has('live-spec-captures'))
assert.equal(mock.state.files.size, 1)
await c.upload(png)
assert.equal(mock.state.calls.filter((x) => x === 'POST /repos/me/demo/git/refs').length, 1, '가지는 한 번만 만든다')
await assert.rejects(c.upload('data:text/plain;base64,AAAA'), /캡처 형식/)
await c.addThread('대시보드', '[대시보드] 캡처 있음', { specId: 'x', route: '/', mock: [] }, `사진 첨부\n\n${md}`, {})
console.log('통과  캡처 업로드')

// 목록: 답글·해결·풀 리퀘스트 거르기·다른 메뉴 거르기
await c.reply('1', '확인했습니다')
await c.setResolved('1', true)
mock.state.issues.push({ number: 99, repo: 'me/demo', title: 'PR', body: '', state: 'open', pull_request: {}, labels: [{ name: '화면코멘트' }, { name: '메뉴::대시보드' }], user: { login: 'x' }, created_at: 't', updated_at: 't' })
let threads = await c.listThreads('대시보드')
assert.equal(threads.length, 2, '풀 리퀘스트는 뺀다')
const t1 = threads.find((t) => t.id === '1')
assert.deepEqual({ specId: t1.specId, route: t1.route, branch: t1.branch, sha: t1.sha, resolved: t1.resolved, closedBy: t1.closedBy }, { specId: 'login-btn', route: '/login', branch: 'main', sha: 'abc1234', resolved: true, closedBy: 'tester' })
assert.deepEqual(t1.at, { css: '#app > button' })
assert.deepEqual(t1.notes.map((n) => [n.author, n.body]), [['tester', '버튼이 눌리지 않아요'], ['tester', '확인했습니다']])
const t2 = threads.find((t) => t.id === '2')
assert.equal(t2.notes[0].body, '사진 첨부')
assert.equal(t2.notes[0].image, md.match(/\((.*)\)/)[1])
assert.equal((await c.listThreads('설정')).length, 0)
await c.setResolved('1', false)
assert.equal((await c.listThreads('대시보드')).find((t) => t.id === '1').resolved, false)
assert.match(c.listUrl('대시보드'), /\/me\/demo\/issues\?q=is%3Aissue%20label%3A%22%ED%99%94%EB%A9%B4%EC%BD%94%EB%A9%98%ED%8A%B8%22/)
console.log('통과  목록·답글·해결')

// 화면 코멘트가 아닌 이슈·풀 리퀘스트는 건드리지 못한다
mock.state.issues.push({ number: 100, repo: 'me/demo', title: '기능정의', body: '', state: 'open', labels: [{ name: 'spec' }], user: { login: 'x' }, created_at: 't', updated_at: 't' })
await assert.rejects(c.setResolved('100', true), /화면 코멘트가 아닙니다/)
await assert.rejects(c.reply('100', 'x'), /화면 코멘트가 아닙니다/)
await assert.rejects(c.setResolved('99', true), /화면 코멘트가 아닙니다/)
assert.equal(mock.state.issues.find((i) => i.number === 100).state, 'open')
console.log('통과  화면 코멘트만 건드림')

// 라벨을 못 붙이는 권한이면 이슈는 생겼음을 알리고 다시 올리지 않게 한다
mock.state.dropLabels = true
await assert.rejects(c.addThread('대시보드', 't', { specId: 'x', route: '/', mock: [] }, 'b', {}), (e) => e.created === true && e.status === 403 && /Triage/.test(e.message))
mock.state.dropLabels = false
console.log('통과  라벨 권한')

assert.deepEqual(await c.members('day'), [{ username: 'dayoung', name: 'dayoung' }])
const kit = await c.addKitRequest('개선', '내용')
assert.match(kit.url, /^https:\/\/github\.example\/me\/kit\/issues\/\d+$/)
assert.equal(mock.state.issues.at(-1).repo, 'me/kit')
console.log('통과  멤버·개선 요청')

// 설정이 없거나 값이 잘못되면 꺼진 채로 안내만 한다. COMMENT_PROVIDER 를 안 적으면 깃랩이다
const probe = (env) =>
  JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', `const c = await import(${JSON.stringify(`${root}/proxy/comments.js`)}); console.log(JSON.stringify({ ready: c.ready, host: c.hostName, status: c.status() }))`], {
      cwd: os.tmpdir(),
      env: { PATH: process.env.PATH, ...env },
    }).toString(),
  )
assert.deepEqual(probe({}), { ready: false, host: '깃랩', status: '깃랩 코멘트가 꺼져 있습니다. .env에 GITLAB_URL을 넣어 주세요' })
assert.deepEqual(probe({ GITLAB_URL: 'https://gl.example', GITLAB_TOKEN: 't', GITLAB_PROJECT_ID: '1' }).host, '깃랩')
assert.equal(probe({ GITLAB_URL: 'https://gl.example', GITLAB_TOKEN: 't', GITLAB_PROJECT_ID: '1' }).ready, true)
assert.match(probe({ COMMENT_PROVIDER: 'github' }).status, /GITHUB_TOKEN/)
assert.match(probe({ COMMENT_PROVIDER: 'github', GITHUB_TOKEN: 't' }).status, /GITHUB_REPO/)
assert.match(probe({ COMMENT_PROVIDER: 'github', GITHUB_TOKEN: 't', GITHUB_REPO: 'nope' }).status, /owner\/repo/)
assert.match(probe({ COMMENT_PROVIDER: 'bitbucket' }).status, /gitlab 또는 github/)
console.log('통과  제공자 고르기·꺼진 상태')

mock.close()
