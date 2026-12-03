import { Hono } from 'hono'
import { postComment } from './backlog.js'
import { findIssueKey, parseWorkflowCompleted, verifySignature } from './circleci.js'

export type Bindings = {
  CIRCLECI_WEBHOOK_SECRET?: string
  BACKLOG_SPACE?: string
  BACKLOG_API_KEY?: string
  BACKLOG_WEBHOOK_SECRET?: string
  CIRCLECI_API_TOKEN?: string
  CIRCLECI_PROJECT_SLUG?: string
}

export function createApp(options: { fetch?: typeof fetch } = {}) {
  const doFetch = options.fetch ?? fetch
  const app = new Hono<{ Bindings: Bindings }>()
  app.get('/', (c) => c.text('Hello Hono!'))
  app.post('/webhooks/circleci', async (c) => {
    const raw = await c.req.text()
    const secret = c.env.CIRCLECI_WEBHOOK_SECRET
    if (!secret || !(await verifySignature(raw, c.req.header('circleci-signature'), secret))) {
      return c.body(null, 401)
    }
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      return c.body(null, 400)
    }
    try {
      const wf = parseWorkflowCompleted(json)
      if (!wf) return c.body(null, 204)
      const issueKey = findIssueKey(wf.branch, wf.subject)
      if (!issueKey) return c.body(null, 204)
      await postComment({
        fetch: doFetch,
        space: c.env.BACKLOG_SPACE ?? '',
        apiKey: c.env.BACKLOG_API_KEY ?? '',
        issueKey,
        content: `CircleCI workflow "${wf.name}" ${wf.status}: ${wf.url}`,
      })
      return c.body(null, 200)
    } catch {
      return c.body(null, 502)
    }
  })
  return app
}

export default createApp()
