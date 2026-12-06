// 코멘트 이슈 형식 점검.  실행: npm run check:comments
//   1) proxy/gitlab.js 와 overlay/gitlab-browser.js 의 "여기부터 … 여기까지" 블록이 글자 하나까지 같은지
//   2) 새 형식(내용·위치·참고사항 + 숨은 꼬리표)과 예전 형식(첫 줄 꼬리표) 이슈를 둘 다 제대로 읽는지
import fs from 'node:fs'
import assert from 'node:assert/strict'

const 블록 = (file, 들여쓰기) => {
  const src = fs.readFileSync(file, 'utf8')
  const 시작 = src.indexOf(`${들여쓰기}// 여기부터 "여기까지"`)
  const 끝 = src.indexOf(`${들여쓰기}// ── 여기까지`)
  assert.ok(시작 >= 0 && 끝 > 시작, `${file} 에서 여기부터/여기까지 표시를 못 찾았습니다`)
  return src.slice(시작, 끝).split('\n').map((l) => l.slice(들여쓰기.length)).join('\n')
}
const 프록시 = 블록('proxy/gitlab.js', '')
assert.equal(블록('overlay/gitlab-browser.js', '  '), 프록시, '두 파일의 코멘트 블록이 다릅니다. 한쪽을 고쳤으면 다른 쪽에도 똑같이 옮기세요')

const { toThread, 본문짓기 } = new Function('HOST', 'PROJECT', 'LABELS', 'api', `${프록시}; return { toThread, 본문짓기 }`)('http://gl', 'g/p', [], async () => [])
const 이슈 = (description) => toThread({ iid: 1, description, state: 'opened', author: { name: '나' }, created_at: 't', web_url: 'u' }, [])

const 새 = 이슈(
  본문짓기('첫 줄\n## 글 안의 소제목\n\n![c](/uploads/a/c.png)', { specId: 'ui-3', route: '/a/b', branch: 'demo/x', sha: '4b2f', mock: ['저장 · 실패'], at: { x: 1 } }, {
    screen: '설정 > 사용자 정보',
    item: '[3] 저장',
    link: 'http://pages/?plan=x&go=/a/b',
  }),
)
assert.deepEqual([새.specId, 새.route, 새.branch, 새.sha, 새.mock, 새.at], ['ui-3', '/a/b', 'demo/x', '4b2f', ['저장 · 실패'], { x: 1 }])
assert.equal(새.notes[0].body, '첫 줄\n## 글 안의 소제목', '패널에는 내용 칸의 글만')
assert.equal(새.notes[0].image, 'http://gl/g/p/uploads/a/c.png')

const 옛 = 이슈('[spec:ui-2] [route:/r] [at:{"x":3}]\n\n예전 글\n\n![c](/uploads/z/c.png)')
assert.deepEqual([옛.specId, 옛.route, 옛.at, 옛.notes[0].body], ['ui-2', '/r', { x: 3 }, '예전 글'])

// 10-27 잠깐 쓴 QA 틀 그대로의 칸 이름(재현환경·증상·재현방법)
const 증상틀 = 이슈('## 재현환경\n\n* x\n\n## 증상\n\n증상 칸 글\n\n## 재현방법\n\n1. y\n\n<!-- 기획 도구 꼬리표 [spec:ui-9] -->')
assert.deepEqual([증상틀.specId, 증상틀.notes[0].body], ['ui-9', '증상 칸 글'])

const 캡처없음 = 이슈(본문짓기('글만', { specId: 'ui-1' }, {}))
assert.deepEqual([캡처없음.specId, 캡처없음.notes[0].body, 캡처없음.notes[0].image], ['ui-1', '글만', null])

console.log('코멘트 이슈 형식 점검 통과')
