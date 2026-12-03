import { describe, expect, it } from 'vitest'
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
