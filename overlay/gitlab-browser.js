// 공유 링크에서 쓰는 깃랩 창구. 서버가 없으므로 브라우저가 깃랩에 직접 말한다.
//
// 토큰을 묶음에 넣어 돌리면 링크를 받은 사람 누구나 그 토큰으로 글을 쓸 수 있다.
// 그래서 넣지 않는다. 대신 보는 사람이 자기 깃랩 계정으로 로그인하고,
// 그 사람 브라우저 안에서만 사는 출입증으로 자기 이름을 달고 코멘트를 쓴다.
//
// 돌려주는 모양은 proxy/server.js 의 /__spec/comments 와 같다. overlay.js 가 양쪽을 구분하지 않게.
;(() => {
  // 깃허브로 구운 묶음에는 깃랩 설정이 없다. 그래도 아래 이슈 본문 함수는 github-browser.js 가 같이 쓰므로 끝까지 정의한다
  const cfg = window.__PK_GITLAB ?? {}

  const HOST = (cfg.host ?? '').replace(/\/+$/, '')
  const PROJECT = cfg.project
  // 코멘트 이슈에 늘 함께 붙일 라벨. .env 의 GITLAB_LABELS 를 bundle.js 가 넘긴다(proxy/gitlab.js 와 같은 값)
  const LABELS = String(cfg.labels ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const CLIENT = cfg.clientId || ''
  const REDIRECT = cfg.redirect || `${location.origin}/`
  const 키 = { token: 'pk.gl.token', verifier: 'pk.gl.verifier', state: 'pk.gl.state', back: 'pk.gl.back' }

  const 저장소 = {
    get: (k) => {
      try {
        return sessionStorage.getItem(k)
      } catch {
        return null
      }
    },
    set: (k, v) => {
      try {
        sessionStorage.setItem(k, v)
      } catch {
        /* 사생활 보호 창에서는 못 쓴다. 그 경우 매번 로그인한다. */
      }
    },
    del: (k) => {
      try {
        sessionStorage.removeItem(k)
      } catch {
        /* 위와 같다 */
      }
    },
  }

  /* ---------------- 로그인 (OAuth PKCE) ---------------- */
  // 비밀값 없이 도는 방식이다. 묶음 안에 감출 것이 아무것도 없다.

  const 무작위 = () => {
    const a = new Uint8Array(32)
    crypto.getRandomValues(a)
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  // 깃랩이나 Pages 가 http 로 떠 있으면 브라우저가 crypto.subtle 을 열어 주지 않는다(보안 연결에서만 열린다).
  // 그때는 SHA-256 을 직접 계산한다. 상수는 소수의 세제곱근·제곱근 소수부에서 뽑는 표준 정의 그대로다.
  const ror = (x, n) => (x >>> n) | (x << (32 - n))
  const 소수 = []
  for (let n = 2; 소수.length < 64; n++) if (소수.every((p) => n % p)) 소수.push(n)
  const 소수부 = (x) => ((x - Math.floor(x)) * 2 ** 32) >>> 0
  const K = 소수.map((p) => 소수부(Math.cbrt(p)))
  const H0 = 소수.slice(0, 8).map((p) => 소수부(Math.sqrt(p)))

  function sha256직접(bytes) {
    const 길이 = bytes.length
    const 덩이 = new Uint8Array(Math.ceil((길이 + 9) / 64) * 64)
    덩이.set(bytes)
    덩이[길이] = 0x80
    const v = new DataView(덩이.buffer)
    v.setUint32(덩이.length - 4, 길이 * 8)
    const H = [...H0]
    const w = new Uint32Array(64)
    for (let i = 0; i < 덩이.length; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = v.getUint32(i + t * 4)
      for (let t = 16; t < 64; t++) {
        const s0 = ror(w[t - 15], 7) ^ ror(w[t - 15], 18) ^ (w[t - 15] >>> 3)
        const s1 = ror(w[t - 2], 17) ^ ror(w[t - 2], 19) ^ (w[t - 2] >>> 10)
        w[t] = w[t - 16] + s0 + w[t - 7] + s1
      }
      let [a, b, c, d, e, f, g, h] = H
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
        ;[h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0]
      }
      ;[a, b, c, d, e, f, g, h].forEach((x, j) => (H[j] = (H[j] + x) | 0))
    }
    const 결과 = new DataView(new ArrayBuffer(32))
    H.forEach((x, j) => 결과.setUint32(j * 4, x))
    return 결과.buffer
  }
  const sha256 = async (bytes) => (crypto.subtle ? crypto.subtle.digest('SHA-256', bytes) : sha256직접(bytes))

  const base64url = (buf) =>
    btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

  async function login() {
    if (!CLIENT) throw new Error('깃랩 앱이 아직 등록되지 않았습니다')
    const verifier = 무작위()
    const state = 무작위()
    저장소.set(키.verifier, verifier)
    저장소.set(키.state, state)
    // 로그인하고 돌아온 뒤 보던 화면으로 되돌아가려고 적어둔다
    저장소.set(키.back, location.pathname + location.search)
    const challenge = base64url(await sha256(new TextEncoder().encode(verifier)))
    const q = new URLSearchParams({
      client_id: CLIENT,
      redirect_uri: REDIRECT,
      response_type: 'code',
      state,
      scope: 'api',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })
    location.href = `${HOST}/oauth/authorize?${q}`
  }

  /** 로그인하고 돌아왔을 때 출입증으로 바꾼다. 주소창에 남은 코드는 지운다. */
  async function 돌아옴() {
    const q = new URLSearchParams(location.search)
    const code = q.get('code')
    if (!code) return false
    const verifier = 저장소.get(키.verifier)
    const 기대한state = 저장소.get(키.state)
    저장소.del(키.verifier)
    저장소.del(키.state)
    // state 가 다르면 내가 시작한 로그인이 아니다. 버린다.
    if (!verifier || q.get('state') !== 기대한state) return false

    const res = await fetch(`${HOST}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        client_id: CLIENT,
        redirect_uri: REDIRECT,
        code_verifier: verifier,
      }),
    })
    if (!res.ok) throw new Error(`로그인하지 못했습니다 (${res.status})`)
    const t = await res.json()
    저장소.set(키.token, t.access_token)
    const back = 저장소.get(키.back) || '/'
    저장소.del(키.back)
    history.replaceState(null, '', back)
    return true
  }

  const token = () => 저장소.get(키.token)
  const logout = () => 저장소.del(키.token)

  /* ---------------- 깃랩 부르기 ---------------- */

  const api = async (path, init = {}, project = PROJECT) => {
    const t = token()
    if (!t) throw Object.assign(new Error('로그인이 필요합니다'), { needLogin: true })
    const res = await fetch(`${HOST}/api/v4/projects/${encodeURIComponent(project)}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    })
    if (res.status === 401) {
      // 출입증이 만료됐다. 다시 로그인하면 된다.
      logout()
      throw Object.assign(new Error('로그인이 만료됐습니다. 다시 로그인해 주세요'), { needLogin: true })
    }
    if (!res.ok) throw Object.assign(new Error(`깃랩 응답 ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`), { status: res.status })
    if (init.blob) return res.blob()
    return res.status === 204 ? null : res.json()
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
  const 캡처 = /\s*!\[[^\]\n]*\]\(((?:\/[^)\s]*uploads\/|https?:\/\/[^)\s]*\/live-spec-captures\/)[^)\s]+)\)\s*$/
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
    const 그림 = d.match(/!\[[^\]\n]*\]\((?:\/[^)\s]*uploads\/|https?:\/\/[^)\s]*\/live-spec-captures\/)[^)\s]+\)/)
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
      image: m ? (/^https?:/.test(m[1]) ? m[1] : `${HOST}${m[1].startsWith('/uploads/') ? `/${PROJECT}` : ''}${m[1]}`) : null,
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

  // 코멘트 해결(이슈 닫기·다시 열기)은 정해 둔 계정만. 비워 두면 누구나(예전처럼).
  // 깃랩 화면에서 이슈를 직접 닫는 건 깃랩 권한대로라 여기서 막지 못한다
  const RESOLVERS = String(cfg.resolvers ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  let 나 = null
  const 해결가능 = async () => {
    if (!RESOLVERS.length) return true
    나 ??= window.__pkGitlab.me()
    return RESOLVERS.includes((await 나)?.username)
  }

  // 이슈 본문을 짓고 읽는 법. overlay/github-browser.js 가 같은 모양으로 쓰고 읽게 내보낸다
  window.__pkIssueFormat = { LABEL, 본문짓기, toThread }
  if (!cfg.host) return

  window.__pkGitlab = {
    설정됨: Boolean(CLIENT),
    로그인됨: () => Boolean(token()),
    login,
    logout,
    돌아옴,

    /** GET /__spec/comments?menu= 와 같은 모양 */
    async comments(menu) {
      if (!CLIENT) return { off: true, message: '깃랩 앱이 등록되지 않아 코멘트가 꺼져 있습니다' }
      if (!token()) return { off: true, message: '깃랩에 로그인하면 코멘트를 보고 쓸 수 있습니다', needLogin: true }
      return {
        threads: await listThreads(menu),
        listUrl: listUrl(menu),
        canResolve: await 해결가능(),
      }
    },

    /** POST /__spec/comments 와 같은 모양 */
    async post(payload, path = '') {
      // 화면 캡처(data URL)가 왔으면 프로젝트 첨부로 올려 본문 끝에 붙인다. 읽을 때 toThread 가 다시 떼어 image 로 준다.
      // 캡처 때문에 코멘트를 잃지 않는다. 못 올리면 글만 올리고 captureDropped 로 화면에 알린다
      let captureDropped = false
      const 캡처붙임 = async (text) => {
        if (!payload.image) return text
        try {
          if (!/^data:image\/png;base64,./.test(payload.image)) throw new Error('캡처 형식이 올바르지 않습니다')
          const form = new FormData()
          form.append('file', await (await fetch(payload.image)).blob(), 'capture.png')
          const res = await fetch(`${HOST}/api/v4/projects/${encodeURIComponent(PROJECT)}/uploads`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token()}` },
            body: form,
          })
          if (!res.ok) throw new Error(`깃랩에 캡처를 올리지 못했습니다 (${res.status})`)
          return `${text}\n\n${(await res.json()).markdown}`
        } catch (err) {
          console.warn('[기획 도구] 화면 캡처를 깃랩에 올리지 못해 글만 올립니다', err)
          captureDropped = true
          return text
        }
      }
      if (path.endsWith('/resolve')) {
        if (!(await 해결가능())) throw new Error('코멘트 해결은 기획 담당자만 할 수 있습니다')
        await api(`/issues/${payload.iid}`, {
          method: 'PUT',
          body: JSON.stringify({ state_event: payload.resolved ? 'close' : 'reopen' }),
        })
      } else if (payload.iid) {
        await api(`/issues/${payload.iid}/notes`, { method: 'POST', body: JSON.stringify({ body: await 캡처붙임(payload.body) }) })
      } else {
        // 공유 링크는 구울 때의 프론트 갈래·커밋을 본다. 그걸 그대로 박는다.
        const tags = {
          specId: payload.specId,
          route: payload.route,
          branch: cfg.branch,
          sha: cfg.sha,
          mock: [...(window.__pkMock?.쓴것 ?? [])],
          at: payload.at,
        }
        // 이슈를 본 사람이 그 화면을 바로 열 수 있게 이 공유 링크의 그 화면 주소를 적는다
        const slug = window.__PK_PLAN?.slug
        const link = cfg.redirect && slug ? `${cfg.redirect.replace(/\/?$/, '/')}?plan=${slug}&go=${payload.route}` : ''
        const 곁 = { screen: payload.screen, item: payload.item, link }
        라벨확인(
          await api('/issues', {
            method: 'POST',
            body: JSON.stringify({ title: payload.title, description: 본문짓기(await 캡처붙임(payload.body), tags, 곁), labels: labelsOf(payload.menu) }),
          }),
        )
      }
      return { ok: true, captureDropped }
    },

    // 기획 도구 개선 요청을 남길 도구 저장소가 정해져 있나. 없으면 버튼이 안 뜬다
    개선요청됨: Boolean(CLIENT && cfg.kitProject),

    /** POST /__spec/kit-request 와 같은 모양. Guest 면 깃랩이 라벨을 떼지만 이슈는 남으니 라벨은 확인하지 않는다 */
    async kitRequest({ title, description }) {
      const made = await api('/issues', { method: 'POST', body: JSON.stringify({ title, description, labels: '개선요청' }) }, cfg.kitProject)
      return { iid: made.iid, url: made.web_url }
    },

    /** 그 건이 바꾼 코드(.patch). 공유 링크 밖(pages 가지의 patches/)에 있어 깃랩이 권한을 본다. Guest 는 403, 파일이 없거나 프로젝트를 못 보면 404 */
    async patch(slug) {
      try {
        return await api(`/repository/files/${encodeURIComponent(`patches/${slug}.patch`)}/raw?ref=pages`, { blob: true }, cfg.pagesProject)
      } catch (err) {
        if (err.status === 403) throw new Error('코드를 받지 못했습니다. 기획 레포에 Reporter 이상 권한이 있어야 합니다')
        if (err.status === 404) throw new Error('코드 파일을 찾지 못했습니다. 기획 레포 Reporter 이상 권한이 없거나 공유 링크가 아직 올라가지 않았을 수 있습니다 (깃랩 응답 404)')
        throw err
      }
    },

    async members(q = '') {
      if (!token()) return []
      const list = await api(`/members/all?per_page=50${q ? `&query=${encodeURIComponent(q)}` : ''}`)
      return (list ?? []).map((m) => ({ username: m.username, name: m.name }))
    },

    async me() {
      const t = token()
      if (!t) return null
      try {
        const res = await fetch(`${HOST}/api/v4/user`, { headers: { Authorization: `Bearer ${t}` } })
        if (!res.ok) return null
        const u = await res.json()
        return { name: u.name, username: u.username }
      } catch {
        return null
      }
    },
  }
})()
