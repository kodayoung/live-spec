#!/usr/bin/env bash
# 공유 링크를 Pages 에 올린다.  실행: npm run deploy
# 깃랩 Pages 가 기본이고, .env 의 COMMENT_PROVIDER=github 이면 깃허브 Pages 로 올린다.
#
# public/ 은 8MB 가 넘는 빌드 결과라 main 에 커밋하지 않는다. 대신 `pages` 라는
# 일회용 가지에 통째로 덮어쓴다. 매번 새로 만들어 강제로 밀어넣으므로
# 저장소 역사에 빌드 결과가 쌓이지 않는다.
#
# (변수 이름은 영문으로. bash 는 한글 변수명을 못 쓴다.)
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d public ] || { echo "public/ 이 없습니다. 먼저 npm run bundle 을 실행하세요."; exit 1; }

# .env 의 PAGES_REPO 로 올린다. 비면 지금 가지가 따라가는 원격(기획 도구 저장소)으로.
remote=$(sed -n 's/^PAGES_REPO=//p' .env 2>/dev/null | tr -d '\r')
[ -n "$remote" ] || remote=$(git remote get-url "$(git config "branch.$(git branch --show-current).remote" || echo origin)")
provider=$(sed -n 's/^COMMENT_PROVIDER=//p' .env 2>/dev/null | tr -d '\r' | tr '[:upper:]' '[:lower:]')
[ -n "$provider" ] || provider=$(printf '%s' "${COMMENT_PROVIDER:-gitlab}" | tr '[:upper:]' '[:lower:]')
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

if [ "$provider" = "github" ]; then
  # 깃허브 Pages 는 가지의 뿌리나 docs/ 폴더만 내보낸다. docs/ 에 두면 patches/ 는 주소로 열리지 않는다.
  # 저장소 Settings → Pages → Deploy from a branch → pages / /docs 로 한 번 정해 둔다
  cp -r public "$tmp/docs"
  touch "$tmp/docs/.nojekyll"
else
  cp -r public "$tmp/public"
  cp deploy/pages-ci.yml "$tmp/.gitlab-ci.yml"
fi
# 건마다 코드 변경(npm run bundle 이 뜬 것). Pages 로 내보내는 폴더 밖이라 주소로는 안 열리고
# 패널 [코드 받기]가 깃랩·깃허브 API 로 받는다 - 저장소를 읽을 수 있는 사람만
if [ -d patches ]; then cp -r patches "$tmp/patches"; fi

cd "$tmp"
git init -q
git add -A
git commit -q -m "공유 링크 $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$remote" HEAD:pages

if [ "$provider" = "github" ]; then
  echo "올렸습니다. 깃허브가 Pages 를 다시 내보내면(1~2분) 주소에 반영됩니다:"
  echo "  저장소 → Settings → Pages (pages 가지 /docs)"
else
  echo "올렸습니다. 깃랩에서 파이프라인이 끝나면 주소가 나옵니다:"
  echo "  프로젝트 → Deploy → Pages"
fi
