// 프로젝트 데이터 폴더. 스펙·목업·스냅샷·plans.yaml 은 도구 밖 프로젝트 쪽에 두고 .env 의 PROJECT_DIR 로 가리킨다.
// 비워 두면 도구 안 example/ 을 읽는다
import fs from 'node:fs'
import path from 'node:path'

export const PROJECT_DIR = path.resolve(process.env.PROJECT_DIR || 'example')
export const 프로젝트 = (...p) => path.join(PROJECT_DIR, ...p)

// 오타가 나도 빈 목록으로 조용히 돌아서 plans.yaml 탓으로 보이기 쉽다
if (!fs.existsSync(PROJECT_DIR)) console.warn(`⚠  프로젝트 폴더가 없습니다: ${PROJECT_DIR} - .env 의 PROJECT_DIR 을 확인하세요`)
