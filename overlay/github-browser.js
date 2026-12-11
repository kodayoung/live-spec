// 공유 링크에서 쓰는 깃허브 창구. overlay/gitlab-browser.js 와 같은 일을 깃허브 이슈로 한다(COMMENT_PROVIDER=github 로 구운 묶음).
//
// 깃랩처럼 OAuth 로 로그인하지 못한다. 깃허브는 토큰 교환에 비밀값(client secret)이 필요하고
// 그 주소가 브라우저 요청(CORS)을 받지 않아서, 서버 없는 정적 링크에서는 로그인을 끝낼 수 없다.
// 그래서 보는 사람이 자기 깃허브 토큰(fine-grained, 이 저장소만)을 한 번 넣는다.
// 토큰은 그 사람 브라우저 탭(sessionStorage)에만 두고 묶음에는 넣지 않는다. 작성자는 본인으로 찍힌다.
//
// 돌려주는 모양은 window.__pkGitlab 과 같다. overlay.js 는 둘 중 있는 쪽을 쓴다.
// 이슈 본문 모양과 읽는 법은 gitlab-browser.js 가 내보내는 window.__pkIssueFormat 을 그대로 쓴다(그 파일이 먼저 실린다).
;(() => {
  const cfg = window.__PK_GITHUB
  const 형식 = window.__pkIssueFormat
  if (!cfg?.repo || !형식) return

  const WEB = (cfg.url || 'https://github.com').replace(/\/+$/, '')
  const API = WEB === 'https://github.com' ? 'https://api.github.com' : `${WEB}/api/v3`
  const REPO = cfg.repo
  const LABELS = String(cfg.labels ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const CAPTURE_BRANCH = cfg.captureBranch || 'live-spec-captures'
  const CAPTURE_DIR = 'live-spec-captures' // gitlab-browser.js 의 캡처 정규식과 맞물려 있다
  const 키 = 'pk.gh.token'

  const 저장소 = {
    get: () => {
      try {
        return sessionStorage.getItem(키)
      } catch {
        return null
      }
    },
    set: (v) => {
      try {
        sessionStorage.setItem(키, v)
      } catch {
        /* 사생활 보호 창에서는 못 쓴다 */
      }
    },
    del: () => {
      try {
        sessionStorage.removeItem(키)
      } catch {
        /* 위와 같다 */
      }
    },
  }
  const token = () => 저장소.get()
  const logout = () => 저장소.del()

  const api = async (path, init = {}, repo = REPO) => {
    const t = token()
    if (!t) throw Object.assign(new Error('깃허브 토큰이 필요합니다'), { needLogin: true })
    const res = await fetch(`${API}${repo ? `/repos/${repo}` : ''}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${t}`,
        Accept: init.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
    })
    if (res.status === 401) {
      logout()
      throw Object.assign(new Error('깃허브 토큰이 만료됐거나 맞지 않습니다. 다시 넣어 주세요'), { needLogin: true })
    }
    if (!res.ok) throw Object.assign(new Error(`깃허브 응답 ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`), { status: res.status })
    if (init.raw) return res.blob()
    return res.status === 204 ? null : res.json()
  }

  /** 토큰을 받는다. 확인되면 화면을 새로 띄워 코멘트를 다시 읽는다 (깃랩 로그인에서 돌아온 것과 같은 흐름) */
  async function login() {
    const t = prompt(
      `깃허브 토큰을 넣어 주세요. 이 브라우저 탭에만 저장됩니다.\n` +
        `발급: ${WEB}/settings/personal-access-tokens/new → Repository access 에 ${REPO} → Issues: Read and write\n` +
        `(화면 캡처까지 올리려면 Contents: Read and write 도)`,
    )
    if (!t?.trim()) return
    저장소.set(t.trim())
    if (!(await me())) {
      logout()
      alert('토큰으로 깃허브 계정을 확인하지 못했습니다. 토큰을 다시 확인해 주세요')
      return
    }
    location.reload()
  }

  async function me() {
    try {
      const u = await api('/user', {}, '')
      return { name: u.name || u.login, username: u.login }
    } catch {
      return null
    }
  }

  // 깃허브 이슈를 gitlab 모양으로 바꾼다 (proxy/github.js 의 asIssue · asNote 와 같다)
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
  const labelsOf = (menu) => [형식.LABEL, `메뉴::${menu}`, ...LABELS]
  const listUrl = (menu) => `${WEB}/${REPO}/issues?q=${encodeURIComponent(`is:issue ${labelsOf(menu).map((l) => `label:"${l}"`).join(' ')}`)}`

  const notesCache = new Map()
  async function listThreads(menu) {
    const q = `/issues?labels=${encodeURIComponent(labelsOf(menu).join(','))}&sort=updated&direction=desc`
    const [opened, closed] = await Promise.all([api(`${q}&state=open&per_page=100`), api(`${q}&state=closed&per_page=30`)])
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
            c = { notes: c?.notes ?? [] }
          }
        }
        return 형식.toThread(asIssue(it), c.notes)
      }),
    )
  }

  // 라벨을 붙일 권한(Triage 이상)이 없으면 깃허브가 라벨을 말없이 버린다
  const 라벨확인 = (made) => {
    if (!asIssue(made).labels.includes(형식.LABEL)) {
      const msg = `이슈는 만들었지만 라벨이 붙지 않았습니다. 이 저장소에서 Triage 이상 권한이 있어야 합니다. 다시 등록하지 마세요 (이슈 #${made?.number})`
      throw Object.assign(new Error(msg), { status: 403, created: true })
    }
  }
  // 화면 코멘트 이슈만 건드린다 (proxy/github.js 의 코멘트이슈만 과 같다)
  async function 코멘트이슈만(number) {
    const it = await api(`/issues/${number}`)
    if (it.pull_request || !asIssue(it).labels.includes(형식.LABEL)) throw new Error(`#${number} 이슈는 화면 코멘트가 아닙니다`)
  }

  // 화면 캡처는 proxy/github.js 처럼 캡처 가지에 PNG 를 커밋한다. 가지가 없으면 만든다
  async function 캡처올리기(dataUrl) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
    if (!m) throw new Error('캡처 형식이 올바르지 않습니다')
    const ref = encodeURIComponent(CAPTURE_BRANCH).replace(/%2F/g, '/')
    try {
      await api(`/git/ref/heads/${ref}`)
    } catch (err) {
      if (err.status !== 404) throw err
      const blob = await api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: 'live-spec 화면 캡처 보관용 가지입니다.\n', encoding: 'utf-8' }) })
      const tree = await api('/git/trees', { method: 'POST', body: JSON.stringify({ tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: blob.sha }] }) })
      const commit = await api('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'live-spec 캡처 보관용 가지', tree: tree.sha, parents: [] }) })
      await api('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${CAPTURE_BRANCH}`, sha: commit.sha }) }).catch((e) => {
        if (e.status !== 422) throw e
      })
    }
    const name = `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.png`
    const path = `${CAPTURE_DIR}/${name}`
    await api(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `화면 캡처 ${name}`, content: m[1], branch: CAPTURE_BRANCH }) })
    return `![캡처](${WEB}/${REPO}/blob/${ref}/${path}?raw=true)`
  }

  const RESOLVERS = String(cfg.resolvers ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  let 나 = null
  const 해결가능 = async () => {
    if (!RESOLVERS.length) return true
    나 ??= me()
    return RESOLVERS.includes((await 나)?.username?.toLowerCase())
  }

  window.__pkGithub = {
    설정됨: true,
    로그인됨: () => Boolean(token()),
    login,
    logout,
    돌아옴: async () => false, // 다른 곳에 다녀오지 않는다

    async comments(menu) {
      if (!token()) return { off: true, message: '깃허브 토큰을 넣으면 코멘트를 보고 쓸 수 있습니다', needLogin: true }
      return { threads: await listThreads(menu), listUrl: listUrl(menu), canResolve: await 해결가능() }
    },

    async post(payload, path = '') {
      let captureDropped = false
      const 캡처붙임 = async (text) => {
        if (!payload.image) return text
        try {
          return `${text}\n\n${await 캡처올리기(payload.image)}`
        } catch (err) {
          console.warn('[기획 도구] 화면 캡처를 깃허브에 올리지 못해 글만 올립니다', err)
          captureDropped = true
          return text
        }
      }
      if (path.endsWith('/resolve')) {
        if (!(await 해결가능())) throw new Error('코멘트 해결은 기획 담당자만 할 수 있습니다')
        await 코멘트이슈만(payload.iid)
        await api(`/issues/${payload.iid}`, {
          method: 'PATCH',
          body: JSON.stringify(payload.resolved ? { state: 'closed', state_reason: 'completed' } : { state: 'open', state_reason: 'reopened' }),
        })
      } else if (payload.iid) {
        await 코멘트이슈만(payload.iid)
        await api(`/issues/${payload.iid}/comments`, { method: 'POST', body: JSON.stringify({ body: await 캡처붙임(payload.body) }) })
      } else {
        const tags = { specId: payload.specId, route: payload.route, branch: cfg.branch, sha: cfg.sha, mock: [...(window.__pkMock?.쓴것 ?? [])], at: payload.at }
        const slug = window.__PK_PLAN?.slug
        const link = cfg.redirect && slug ? `${cfg.redirect.replace(/\/?$/, '/')}?plan=${slug}&go=${payload.route}` : ''
        const 곁 = { screen: payload.screen, item: payload.item, link }
        라벨확인(
          await api('/issues', {
            method: 'POST',
            body: JSON.stringify({ title: payload.title, body: 형식.본문짓기(await 캡처붙임(payload.body), tags, 곁), labels: labelsOf(payload.menu) }),
          }),
        )
      }
      return { ok: true, captureDropped }
    },

    개선요청됨: Boolean(cfg.kitRepo),
    async kitRequest({ title, description }) {
      const made = await api('/issues', { method: 'POST', body: JSON.stringify({ title, body: description, labels: ['개선요청'] }) }, cfg.kitRepo)
      return { iid: made.number, url: made.html_url }
    },

    /** 그 건이 바꾼 코드(.patch). pages 가지의 patches/ 에 있고 Pages 로는 열리지 않는다. 저장소를 읽을 수 있어야 받는다 */
    async patch(slug) {
      try {
        return await api(`/contents/patches/${encodeURIComponent(slug)}.patch?ref=pages`, { raw: true }, cfg.pagesProject)
      } catch (err) {
        if (err.status === 404) throw new Error('코드 파일을 찾지 못했습니다. 기획 레포를 읽을 권한이 없거나 공유 링크가 아직 올라가지 않았을 수 있습니다 (깃허브 응답 404)')
        throw err
      }
    },

    async members(q = '') {
      if (!token()) return []
      const list = await api('/assignees?per_page=100')
      const s = q.toLowerCase()
      return (list ?? []).filter((u) => !s || u.login.toLowerCase().includes(s)).map((u) => ({ username: u.login, name: u.login }))
    },

    me,
  }
})()
