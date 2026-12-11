// 깃허브 API 흉내. 코멘트 기능을 진짜 저장소 없이 시험하려는 것이다. (점검 스크립트와 손으로 해 볼 때 같이 쓴다)
//   손으로 띄우기:  node scripts/mock-github.js 4010
//   그리고 .env 에  COMMENT_PROVIDER=github  GITHUB_URL=http://127.0.0.1:4010  GITHUB_TOKEN=test  GITHUB_REPO=me/demo
import http from 'node:http'
import { pathToFileURL } from 'node:url'

export function startMockGithub({ port = 0, dropLabels = false } = {}) {
  const state = { issues: [], comments: {}, refs: new Set(), files: new Map(), calls: [], dropLabels }
  const user = { login: 'tester', name: 'Test User' }
  // 공유 링크(overlay/github-browser.js)도 브라우저에서 부르므로 진짜 깃허브처럼 CORS 를 연다
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE', 'Access-Control-Allow-Private-Network': 'true' }
  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', ...cors })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  const view = (it) => ({ ...it, comments: (state.comments[it.number] ?? []).length })

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const path = url.pathname.replace(/^\/api\/v3/, '')
    let body = ''
    for await (const c of req) body += c
    const json = body ? JSON.parse(body) : {}
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      return res.end()
    }
    state.calls.push(`${req.method} ${path}`)
    if (req.headers.authorization !== 'Bearer test') return send(res, 401, { message: 'Bad credentials' })

    if (path === '/user') return send(res, 200, user)
    let m
    if ((m = path.match(/^\/repos\/([^/]+\/[^/]+)$/))) return m[1] === 'me/missing' ? send(res, 404, { message: 'Not Found' }) : send(res, 200, { full_name: m[1] })
    if ((m = path.match(/^\/repos\/([^/]+\/[^/]+)\/(.*)$/))) {
      const [, repo, rest] = m
      if (repo === 'me/missing') return send(res, 404, { message: 'Not Found' })
      if (rest === 'assignees') return send(res, 200, [{ login: 'tester' }, { login: 'dayoung' }])
      if (rest === 'issues' && req.method === 'GET') {
        const want = (url.searchParams.get('labels') ?? '').split(',').filter(Boolean)
        const st = url.searchParams.get('state') ?? 'open'
        const per = Number(url.searchParams.get('per_page') ?? 30)
        const list = state.issues
          .filter((i) => i.repo === repo && i.state === st && want.every((w) => i.labels.some((l) => l.name === w)))
          .reverse()
          .slice(0, per)
        return send(res, 200, list.map(view))
      }
      if (rest === 'issues' && req.method === 'POST') {
        const labels = state.dropLabels ? [] : (json.labels ?? []).map((name) => ({ name }))
        const n = state.issues.length + 1
        const it = { number: n, repo, title: json.title, body: json.body, state: 'open', labels, user, html_url: `https://github.example/${repo}/issues/${n}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
        state.issues.push(it)
        return send(res, 201, view(it))
      }
      if ((m = rest.match(/^issues\/(\d+)(?:\/(comments))?$/))) {
        const it = state.issues.find((i) => i.number === Number(m[1]) && i.repo === repo)
        if (!it) return send(res, 404, { message: 'Not Found' })
        if (m[2] === 'comments') {
          if (req.method === 'POST') {
            ;(state.comments[it.number] ??= []).push({ user, body: json.body, created_at: new Date().toISOString() })
            it.updated_at = new Date().toISOString()
            return send(res, 201, {})
          }
          return send(res, 200, state.comments[it.number] ?? [])
        }
        if (req.method === 'PATCH') {
          it.state = json.state
          it.state_reason = json.state_reason
          it.closed_by = json.state === 'closed' ? user : null
          it.updated_at = new Date().toISOString()
        }
        return send(res, 200, view(it))
      }
      if (rest.startsWith('git/ref/heads/')) return state.refs.has(decodeURIComponent(rest.slice(14))) ? send(res, 200, {}) : send(res, 404, { message: 'Not Found' })
      if (rest === 'git/blobs') return send(res, 201, { sha: 'blob1' })
      if (rest === 'git/trees') return send(res, 201, { sha: 'tree1' })
      if (rest === 'git/commits') return send(res, 201, { sha: 'commit1', parents: json.parents })
      if (rest === 'git/refs') {
        const name = json.ref.replace('refs/heads/', '')
        if (state.refs.has(name)) return send(res, 422, { message: 'Reference already exists' })
        state.refs.add(name)
        return send(res, 201, {})
      }
      // 파일 읽기: 폴더면 목록, 파일이면 raw 또는 base64. ref 가 없으면 main (원격 지식 베이스·[코드 받기])
      if ((m = rest.match(/^contents\/(.+)$/)) && req.method === 'GET') {
        const ref = url.searchParams.get('ref') ?? 'main'
        const p = decodeURIComponent(m[1])
        const file = state.files.get(`${ref}:${p}`)
        if (file !== undefined) {
          if (/raw/.test(req.headers.accept ?? '')) {
            res.writeHead(200, { 'Content-Type': 'application/octet-stream', ...cors })
            return res.end(Buffer.from(file, 'base64'))
          }
          return send(res, 200, { type: 'file', name: p.split('/').pop(), path: p, content: file, encoding: 'base64' })
        }
        const list = [...state.files.keys()]
          .filter((k) => k.startsWith(`${ref}:${p}/`) && !k.slice(ref.length + p.length + 2).includes('/'))
          .map((k) => ({ type: 'file', name: k.split('/').pop(), path: k.slice(ref.length + 1) }))
        return list.length ? send(res, 200, list) : send(res, 404, { message: 'Not Found' })
      }
      if ((m = rest.match(/^contents\/(.+)$/)) && req.method === 'PUT') {
        if (!state.refs.has(json.branch)) return send(res, 404, { message: 'Branch not found' })
        state.files.set(`${json.branch}:${m[1]}`, json.content)
        return send(res, 201, { content: { path: m[1] } })
      }
    }
    send(res, 404, { message: `mock: ${req.method} ${path}` })
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, state, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startMockGithub({ port: Number(process.argv[2] ?? 4010) })
  console.log(`깃허브 API 흉내: ${url}  (토큰은 test, 저장소는 me/demo 처럼 아무거나)`)
}
