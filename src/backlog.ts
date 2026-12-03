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
