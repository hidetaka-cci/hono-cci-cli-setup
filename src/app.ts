import { Hono } from 'hono'

export type Bindings = {
  CIRCLECI_WEBHOOK_SECRET?: string
  BACKLOG_SPACE?: string
  BACKLOG_API_KEY?: string
  BACKLOG_WEBHOOK_SECRET?: string
  CIRCLECI_API_TOKEN?: string
  CIRCLECI_PROJECT_SLUG?: string
}

export function createApp() {
  const app = new Hono<{ Bindings: Bindings }>()
  app.get('/', (c) => c.text('Hello Hono!'))
  return app
}

export default createApp()
