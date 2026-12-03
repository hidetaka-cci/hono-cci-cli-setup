export async function verifySignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
): Promise<boolean> {
  if (!header) return false
  const entry = header
    .split(',')
    .map((s) => s.trim())
    .find((s) => s.startsWith('v1='))
  if (!entry) return false
  const hex = entry.slice(3)
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex))
    return false
  const sig = new Uint8Array(hex.length / 2)
  for (let i = 0; i < sig.length; i++) {
    sig[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(rawBody))
}

export type WorkflowCompleted = {
  name: string
  status: string
  url: string
  branch?: string
  subject?: string
}

type Loose = { [k: string]: Loose | string | undefined }

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined
}

export function parseWorkflowCompleted(
  body: unknown,
): WorkflowCompleted | undefined {
  const b = body as Loose | null | undefined
  if (!b || typeof b !== 'object' || b.type !== 'workflow-completed')
    return undefined
  const wf = b.workflow as Loose | undefined
  const pipeline = b.pipeline as Loose | undefined
  const vcs = pipeline?.vcs as Loose | undefined
  const tp = pipeline?.trigger_parameters as Loose | undefined
  const git = tp?.git as Loose | undefined
  const gitlab = tp?.gitlab as Loose | undefined
  const commit = vcs?.commit as Loose | undefined
  return {
    name: str(wf?.name) ?? '',
    status: str(wf?.status) ?? '',
    url: str(wf?.url) ?? '',
    branch: str(vcs?.branch) ?? str(git?.branch),
    subject: str(commit?.subject) ?? str(gitlab?.commit_title),
  }
}

export function findIssueKey(
  ...texts: (string | undefined)[]
): string | undefined {
  for (const t of texts) {
    const m = t?.match(/[A-Z][A-Z0-9_]*-\d+/)
    if (m) return m[0]
  }
  return undefined
}

export async function triggerPipeline(opts: {
  fetch: typeof fetch
  token: string
  projectSlug: string
  issueKey: string
}): Promise<void> {
  const res = await opts.fetch(
    `https://circleci.com/api/v2/project/${opts.projectSlug}/pipeline`,
    {
      method: 'POST',
      headers: {
        'Circle-Token': opts.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parameters: { backlog_issue_key: opts.issueKey },
      }),
    },
  )
  if (!res.ok) throw new Error(`CircleCI responded ${res.status}`)
}
