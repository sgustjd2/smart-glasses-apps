// 앱을 올렸거나 올리려는 사람의 GitHub 아이디가 그대로인지 번호로 확인한다.
// 아이디를 바꾸면 다른 사람이 옛 아이디를 가져가 받는 링크의 내용을 바꿔 놓을 수 있다.
import { record } from './admin.ts'
import type { Env } from './worker.ts'

/** 한 번에 확인하는 사람 수. 무료 요금제는 한 번 실행에 바깥 요청을 50번까지 보낸다. */
export const PER_RUN = 40

/** hour는 1970년부터 지난 시간 수. 사람이 많으면 시간마다 이어서 확인한다. */
export async function checkLogins(env: Env, hour: number) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return
  // 처음 올려 승인을 기다리는 사람도 본다. 아이디가 바뀌었으면 승인되지 않는다.
  const makers = "FROM users WHERE github_id > 0 AND github_login <> '' AND id IN (SELECT user_id FROM published UNION SELECT user_id FROM submissions WHERE status = 'pending')"
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n ${makers}`).first<number>('n')) ?? 0
  if (!total) return
  const from = total > PER_RUN ? (hour * PER_RUN) % total : 0
  const { results } = await env.DB.prepare(
    `SELECT * FROM (SELECT id, github_id, github_login AS login ${makers} ORDER BY id LIMIT ?1 OFFSET ?2) UNION SELECT * FROM (SELECT id, github_id, github_login ${makers} ORDER BY id LIMIT ?3)`,
  )
    // 끝까지 가면 처음부터 채운다.
    .bind(PER_RUN, from, Math.max(0, from + Math.min(PER_RUN, total) - total))
    .all<{ id: number; github_id: number; login: string }>()
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'app-gallery', Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}` }
  for (const { id, github_id, login } of results) {
    const answer = await fetch(`https://api.github.com/user/${github_id}`, { headers })
    // 없어진 계정은 404. 그 밖의 실패(횟수 제한, 장애)에는 아무것도 바꾸지 않고 다음에 다시 한다.
    if (!answer.ok && answer.status !== 404) return console.error('GitHub 아이디 확인 실패', answer.status)
    const now = answer.ok ? (await answer.json<{ login?: unknown }>()).login : ''
    if (typeof now !== 'string' || now.toLowerCase() === login.toLowerCase()) continue
    // users의 GitHub 아이디가 바뀌면 승인 때의 아이디와 달라져 그 사람의 앱이 숨는다.
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET github_login = '' WHERE github_login = ? COLLATE NOCASE AND id <> ?").bind(now, id),
      env.DB.prepare('UPDATE users SET github_login = ? WHERE id = ?').bind(now, id),
      ...(login ? [record(env.DB, now ? 'GitHub 아이디 바뀜' : 'GitHub 계정 없어짐', login, now && `새 아이디 ${now}`)] : []),
    ])
  }
}
