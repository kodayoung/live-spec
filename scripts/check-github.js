// 깃허브 코멘트 점검.  실행: npm run check:github
//   진짜 깃허브에는 아무것도 만들지 않는다. scripts/mock-github.js 가 흉내 내는 API 를 상대로
//   등록·목록·답글·해결·캡처·권한 문제를 돌려 보고, 깃랩이 기본값인지도 본다.
//   공유 링크(overlay/github-browser.js)·원격 지식 베이스(proxy/kbremote.js)·Pages 올리기(scripts/deploy-pages.sh)도 본다.
//   공유 링크 점검에는 Chrome 이 필요하다. 없다면 npx playwright install chromium 을 한 번 실행하세요.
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

// 원격 지식 베이스: 저장소 snapshots/ 의 보관본 중 이름이 가장 늦은 것을 받는다
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64')
mock.state.files.set('main:snapshots/2026-12-01.json', b64({ v: 1 }))
mock.state.files.set('main:snapshots/2026-12-09.json', b64({ v: 2 }))
mock.state.files.set('main:snapshots/readme.md', b64('x'))
const kb = await import(`${root}/proxy/kbremote.js`)
assert.equal(kb.remoteReady, true)
assert.match(kb.remoteStatus(), /깃허브.*me\/demo \/ snapshots/)
const got = await kb.fetchRemoteKb()
assert.equal(got.file, '2026-12-09.json')
assert.deepEqual(got.snapshot, { v: 2 })
console.log('통과  원격 지식 베이스')

// Pages 올리기: 깃허브면 pages 가지의 docs/ 에 묶음(.nojekyll 포함), patches/ 는 그 밖. 깃랩이면 예전 그대로
const 올려보기 = (provider) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-spec-deploy-'))
  const bare = path.join(dir, 'pages.git')
  execFileSync('git', ['init', '-q', '--bare', bare])
  fs.mkdirSync(path.join(dir, 'scripts'))
  fs.mkdirSync(path.join(dir, 'deploy'))
  fs.copyFileSync(path.join(root, 'scripts/deploy-pages.sh'), path.join(dir, 'scripts/deploy-pages.sh'))
  fs.copyFileSync(path.join(root, 'deploy/pages-ci.yml'), path.join(dir, 'deploy/pages-ci.yml'))
  fs.mkdirSync(path.join(dir, 'public/__spec'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'public/index.html'), 'hi')
  fs.writeFileSync(path.join(dir, 'public/__spec/overlay.js'), '')
  fs.mkdirSync(path.join(dir, 'patches'))
  fs.writeFileSync(path.join(dir, 'patches/demo.patch'), 'diff')
  fs.writeFileSync(path.join(dir, '.env'), `PAGES_REPO=${bare}\nCOMMENT_PROVIDER=${provider}\n`)
  const who = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
  execFileSync('bash', [path.join(dir, 'scripts/deploy-pages.sh')], { env: { ...process.env, ...who }, stdio: 'ignore' })
  return execFileSync('git', ['-C', bare, 'ls-tree', '-r', '--name-only', 'pages']).toString().trim().split('\n').sort()
}
assert.deepEqual(올려보기('github'), ['docs/.nojekyll', 'docs/__spec/overlay.js', 'docs/index.html', 'patches/demo.patch'])
assert.deepEqual(올려보기('gitlab'), ['.gitlab-ci.yml', 'patches/demo.patch', 'public/__spec/overlay.js', 'public/index.html'])
console.log('통과  Pages 올리기')

// 공유 링크: 서버 없이 브라우저가 깃허브 API 를 부른다. 보는 사람 토큰은 탭에만 있다
const { chromium } = await import('playwright')
const 브라우저 = await chromium.launch()
const 쪽 = await 브라우저.newPage()
const 설정 = { url: mock.url, repo: 'me/demo', labels: '', redirect: 'https://share.test/', kitRepo: 'me/kit', pagesProject: 'me/demo', resolvers: 'tester', branch: 'feat-a', sha: 'abc1234' }
await 쪽.route(`${mock.url}/__share/**`, (r) =>
  r.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<script>window.__PK_GITHUB=${JSON.stringify(설정)};window.__PK_PLAN={slug:'feat-a'}</script>
      <script>${fs.readFileSync(path.join(root, 'overlay/gitlab-browser.js'), 'utf8')}</script>
      <script>${fs.readFileSync(path.join(root, 'overlay/github-browser.js'), 'utf8')}</script>`,
  }),
)
await 쪽.goto(`${mock.url}/__share/`)
mock.state.files.set('pages:patches/feat-a.patch', Buffer.from('diff --git a/x b/x').toString('base64'))
const 공유 = await 쪽.evaluate(async () => {
  const gh = window.__pkGithub
  const out = { gitlab: Boolean(window.__pkGitlab), 꺼짐: await gh.comments('대시보드') }
  sessionStorage.setItem('pk.gh.token', 'test')
  out.나 = await gh.me()
  await gh.post({ title: '[대시보드] 링크에서', body: '링크에서 남긴 의견', specId: 's1', route: '/dash', menu: '대시보드', screen: '대시보드', item: '표', at: null })
  const 목록 = await gh.comments('대시보드')
  const 새것 = 목록.threads.find((t) => t.specId === 's1')
  await gh.post({ iid: 새것.id, body: '답글' })
  await gh.post({ iid: 새것.id, resolved: true }, '/resolve')
  const 다시 = (await gh.comments('대시보드')).threads.find((t) => t.id === 새것.id)
  out.새것 = { branch: 새것.branch, sha: 새것.sha, route: 새것.route, 해결: 다시.resolved, 글: 다시.notes.map((n) => n.body), canResolve: 목록.canResolve }
  out.patch = await (await gh.patch('feat-a')).text()
  out.멤버 = await gh.members('day')
  return out
})
await 브라우저.close()
assert.equal(공유.gitlab, false, '깃허브 묶음에는 깃랩 창구가 없다')
assert.equal(공유.꺼짐.needLogin, true)
assert.deepEqual(공유.나, { name: 'Test User', username: 'tester' })
assert.deepEqual(공유.새것, { branch: 'feat-a', sha: 'abc1234', route: '/dash', 해결: true, 글: ['링크에서 남긴 의견', '답글'], canResolve: true })
assert.match(mock.state.issues.find((i) => i.title === '[대시보드] 링크에서').body, /\* 링크 : https:\/\/share\.test\/\?plan=feat-a&go=\/dash/)
assert.equal(공유.patch, 'diff --git a/x b/x')
assert.deepEqual(공유.멤버, [{ username: 'dayoung', name: 'dayoung' }])
console.log('통과  공유 링크 코멘트·코드 받기')

mock.close()
