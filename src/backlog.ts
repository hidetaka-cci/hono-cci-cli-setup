export async function postComment(opts: {
  fetch: typeof fetch
  space: string
  apiKey: string
  issueKey: string
  content: string
}): Promise<void> {
  const url = `https://${opts.space}/api/v2/issues/${opts.issueKey}/comments?apiKey=${encodeURIComponent(opts.apiKey)}`
  const res = await opts.fetch(url, {
    method: 'POST',
    body: new URLSearchParams({ content: opts.content }),
  })
  if (!res.ok) throw new Error(`Backlog responded ${res.status}`)
}

// Assumption (from memory, unverified): Backlog webhook payload has
// type 2 (issue updated) / 3 (comment added), project.projectKey, content.key_id.
export function parseBacklogEvent(
  body: unknown,
): { issueKey: string } | undefined {
  const b = body as {
    type?: unknown
    project?: { projectKey?: unknown }
    content?: { key_id?: unknown }
  } | null
  if (!b || typeof b !== 'object') return undefined
  if (b.type !== 2 && b.type !== 3) return undefined
  const projectKey = b.project?.projectKey
  const keyId = b.content?.key_id
  if (typeof projectKey !== 'string' || typeof keyId !== 'number')
    return undefined
  return { issueKey: `${projectKey}-${keyId}` }
}
