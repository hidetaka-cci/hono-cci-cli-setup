import { Hono } from 'hono'
import { parseBacklogEvent, postComment } from './backlog.js'
import {
  findIssueKey,
  parseWorkflowCompleted,
  triggerPipeline,
  verifySignature,
} from './circleci.js'
import { safeEqual } from './secure-compare.js'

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
    if (
      !secret ||
      !(await verifySignature(raw, c.req.header('circleci-signature'), secret))
    ) {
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
  app.post('/webhooks/backlog', async (c) => {
    const expected = c.env.BACKLOG_WEBHOOK_SECRET
    const given = c.req.query('secret')
    if (
      !expected ||
      given === undefined ||
      !(await safeEqual(given, expected))
    ) {
      return c.body(null, 401)
    }
    let json: unknown
    try {
      json = await c.req.json()
    } catch {
      return c.body(null, 400)
    }
    const event = parseBacklogEvent(json)
    if (!event) return c.body(null, 204)
    try {
      await triggerPipeline({
        fetch: doFetch,
        token: c.env.CIRCLECI_API_TOKEN ?? '',
        projectSlug: c.env.CIRCLECI_PROJECT_SLUG ?? '',
        issueKey: event.issueKey,
      })
      return c.body(null, 200)
    } catch {
      return c.body(null, 502)
    }
  })
  return app
}

export default createApp()
