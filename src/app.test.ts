import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'

describe('GET /', () => {
  it('returns Hello Hono!', async () => {
    const res = await createApp().request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('Hello Hono!')
  })

  it('accepts env as the third argument', async () => {
    const res = await createApp().request('/', {}, { BACKLOG_SPACE: 'x' })
    expect(res.status).toBe(200)
  })
})

describe('POST /webhooks/circleci', () => {
  const secret = 'cci-secret'
  const env = {
    CIRCLECI_WEBHOOK_SECRET: secret,
    BACKLOG_SPACE: 'example.backlog.com',
    BACKLOG_API_KEY: 'key',
  }
  const sign = (body: string, s = secret) =>
    createHmac('sha256', s).update(body).digest('hex')

  const payload = (over: Record<string, unknown> = {}) =>
    JSON.stringify({
      type: 'workflow-completed',
      workflow: {
        name: 'build',
        status: 'success',
        url: 'https://app.circleci.com/pipelines/x',
      },
      pipeline: {
        vcs: {
          branch: 'feature/PROJ-123-login',
          commit: { subject: 'Add login' },
        },
      },
      ...over,
    })

  const setup = (status = 200) => {
    const fetch = vi.fn(async () => new Response('{}', { status }))
    const app = createApp({
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    const post = (
      body: string,
      headers: Record<string, string> = {
        'circleci-signature': `v1=${sign(body)}`,
      },
      e: Record<string, string> = env,
    ) => app.request('/webhooks/circleci', { method: 'POST', body, headers }, e)
    return { fetch, post }
  }

  it('posts a comment to Backlog on a matching workflow', async () => {
    const { fetch, post } = setup()
    const res = await post(payload())
    expect(res.status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(
      url.startsWith(
        'https://example.backlog.com/api/v2/issues/PROJ-123/comments',
      ),
    ).toBe(true)
    expect(url).toContain('apiKey=key')
    expect(init.method).toBe('POST')
    const content = new URLSearchParams(String(init.body)).get('content')
    expect(content).toContain('build')
    expect(content).toContain('success')
    expect(content).toContain('https://app.circleci.com/pipelines/x')
  })

  it('returns 502 when Backlog fails so CircleCI retries', async () => {
    const { post } = setup(500)
    const res = await post(payload())
    expect(res.status).toBe(502)
  })

  it('returns 400 without calling Backlog when the signed body is not JSON', async () => {
    const { fetch, post } = setup()
    const res = await post('not json')
    expect(res.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  const body = payload()
  it.each([
    ['invalid signature', body, { 'circleci-signature': 'v1=deadbeef' }, env],
    ['missing header', body, {}, env],
    [
      'tampered body',
      payload({ type: 'workflow-completed', extra: 1 }),
      { 'circleci-signature': `v1=${sign(body)}` },
      env,
    ],
    [
      'secret not configured',
      body,
      { 'circleci-signature': `v1=${sign(body)}` },
      { BACKLOG_SPACE: 'example.backlog.com', BACKLOG_API_KEY: 'key' },
    ],
  ])('rejects with 401: %s', async (_name, b, headers, e) => {
    const { fetch, post } = setup()
    const res = await post(b, headers, e)
    expect(res.status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('accepts v1 after other signature versions', async () => {
    const { fetch, post } = setup()
    const res = await post(body, {
      'circleci-signature': `v2=x,v1=${sign(body)}`,
    })
    expect(res.status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['job-completed event', payload({ type: 'job-completed' })],
    [
      'no issue key',
      payload({
        pipeline: {
          vcs: { branch: 'main', commit: { subject: 'Update README' } },
        },
      }),
    ],
  ])('ignores with 204: %s', async (_name, b) => {
    const { fetch, post } = setup()
    const res = await post(b)
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('finds the key in a GitLab commit_title when there is no branch', async () => {
    const { fetch, post } = setup()
    const res = await post(
      payload({
        pipeline: {
          trigger_parameters: { gitlab: { commit_title: 'PROJ-9 fix typo' } },
        },
      }),
    )
    expect(res.status).toBe(200)
    const [url] = fetch.mock.calls[0] as unknown as [string]
    expect(url).toContain('/issues/PROJ-9/comments')
  })

  it('reads the branch from trigger_parameters.git.branch without pipeline.vcs', async () => {
    const { fetch, post } = setup()
    const res = await post(
      payload({
        pipeline: {
          trigger_parameters: { git: { branch: 'feature/PROJ-7-x' } },
        },
      }),
    )
    expect(res.status).toBe(200)
    const [url] = fetch.mock.calls[0] as unknown as [string]
    expect(url).toContain('/issues/PROJ-7/comments')
  })
})

describe('POST /webhooks/backlog', () => {
  const env = {
    BACKLOG_WEBHOOK_SECRET: 's3cret',
    CIRCLECI_API_TOKEN: 'tok',
    CIRCLECI_PROJECT_SLUG: 'gh/org/repo',
  }
  const payload = (type: number) =>
    JSON.stringify({
      type,
      project: { projectKey: 'PROJ' },
      content: { key_id: 123 },
    })

  const setup = (status = 200) => {
    const fetch = vi.fn(async () => new Response('{}', { status }))
    const app = createApp({
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    const post = (
      body: string,
      query = '?secret=s3cret',
      e: Record<string, string> = env,
    ) => app.request(`/webhooks/backlog${query}`, { method: 'POST', body }, e)
    return { fetch, post }
  }

  it('triggers a pipeline on a comment event', async () => {
    const { fetch, post } = setup()
    const res = await post(payload(3))
    expect(res.status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://circleci.com/api/v2/project/gh/org/repo/pipeline')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Circle-Token')).toBe('tok')
    expect(JSON.parse(init.body as string)).toEqual({
      parameters: { backlog_issue_key: 'PROJ-123' },
    })
  })

  it('triggers a pipeline on an issue update event', async () => {
    const { fetch, post } = setup()
    const res = await post(payload(2))
    expect(res.status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns 401 for a wrong secret', async () => {
    const { fetch, post } = setup()
    expect((await post(payload(3), '?secret=nope')).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns 401 for a missing secret', async () => {
    const { fetch, post } = setup()
    expect((await post(payload(3), '')).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns 401 when BACKLOG_WEBHOOK_SECRET is unset', async () => {
    const { fetch, post } = setup()
    expect((await post(payload(3), '?secret=s3cret', {})).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns 204 for other event types', async () => {
    const { fetch, post } = setup()
    const res = await post(payload(1))
    expect(res.status).toBe(204)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns 502 when CircleCI fails', async () => {
    const { post } = setup(500)
    expect((await post(payload(3))).status).toBe(502)
  })

  it('returns 400 for a body that is not JSON', async () => {
    const { fetch, post } = setup()
    expect((await post('not json')).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })
})
