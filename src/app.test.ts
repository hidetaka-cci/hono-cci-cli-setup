import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { MemoryTodoStore } from './store.js'

const opts = {
  token: 's3cret',
  auth0: { domain: 'acme.auth0.com', audience: 'https://todo.example.com/mcp' },
  publicBaseUrl: 'https://todo.example.com',
  today: () => '2026-12-03',
}
const auth = { Authorization: 'Bearer s3cret' }
const json = { ...auth, 'Content-Type': 'application/json' }

let store: MemoryTodoStore
let app: ReturnType<typeof createApp>
beforeEach(() => {
  store = new MemoryTodoStore()
  app = createApp(store, opts)
})

const post = (body: unknown) =>
  app.request('/api/todos', {
    method: 'POST',
    headers: json,
    body: JSON.stringify(body),
  })
const patch = (id: string, body: unknown) =>
  app.request(`/api/todos/${id}`, {
    method: 'PATCH',
    headers: json,
    body: JSON.stringify(body),
  })

describe('GET /', () => {
  it('returns Hello Hono!', async () => {
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('Hello Hono!')
  })
})

describe('/api/todos auth', () => {
  it.each([
    ['no header', {}],
    ['wrong token', { Authorization: 'Bearer nope' }],
  ])('returns 401 with %s and leaves the store alone', async (_n, headers) => {
    const res = await app.request('/api/todos', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'x' }),
    })
    expect(res.status).toBe(401)
    expect(store.list()).toEqual([])
  })
  it('GET without a token is 401', async () => {
    expect((await app.request('/api/todos')).status).toBe(401)
  })
})

describe('/api/todos', () => {
  it('creates, lists in creation order, returns 201', async () => {
    const res = await post({ title: 'a', dueDate: '2026-12-31' })
    expect(res.status).toBe(201)
    const a = await res.json()
    expect(a).toMatchObject({ title: 'a', done: false, dueDate: '2026-12-31' })
    expect(typeof a.id).toBe('string')
    expect(typeof a.createdAt).toBe('string')
    await post({ title: 'b' })
    const list = await (
      await app.request('/api/todos', { headers: auth })
    ).json()
    expect(list.map((t: { title: string }) => t.title)).toEqual(['a', 'b'])
  })
  it('a todo created without dueDate has no dueDate key', async () => {
    const t = await (await post({ title: 'a' })).json()
    expect('dueDate' in t).toBe(false)
  })
  it.each([{}, { title: '' }, { title: '   ' }, { title: 5 }])(
    '400 for title %j',
    async (body) => {
      const res = await post(body)
      expect(res.status).toBe(400)
      expect(typeof (await res.json()).error).toBe('string')
      expect(store.list()).toEqual([])
    },
  )
  it('400 for a body that is not JSON', async () => {
    const res = await app.request('/api/todos', {
      method: 'POST',
      headers: json,
      body: '{',
    })
    expect(res.status).toBe(400)
  })
  it.each([
    '2026-13-01',
    '2026-02-30',
    '12/31/2026',
    '2026-12-31T00:00:00Z',
    20261231,
    true,
    null,
  ])(
    '400 for invalid dueDate %j on create, store unchanged',
    async (dueDate) => {
      const res = await post({ title: 'x', dueDate })
      expect(res.status).toBe(400)
      expect(typeof (await res.json()).error).toBe('string')
      expect(store.list()).toEqual([])
    },
  )
  it('400 for invalid dueDate on update, todo unchanged', async () => {
    const t = await (await post({ title: 'x', dueDate: '2026-12-31' })).json()
    for (const dueDate of ['2026-02-30', '12/31/2026', 5]) {
      expect((await patch(t.id, { dueDate })).status).toBe(400)
    }
    expect(store.list()).toEqual([t])
  })
  it('PATCH updates title and done', async () => {
    const t = await (await post({ title: 'x' })).json()
    const res = await patch(t.id, { title: 'y', done: true })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: t.id, title: 'y', done: true })
  })
  it('PATCH with dueDate null clears the key; without dueDate keeps it', async () => {
    const t = await (await post({ title: 'x', dueDate: '2026-12-31' })).json()
    expect((await (await patch(t.id, { done: true })).json()).dueDate).toBe(
      '2026-12-31',
    )
    const cleared = await (await patch(t.id, { dueDate: null })).json()
    expect('dueDate' in cleared).toBe(false)
    expect('dueDate' in store.list()[0]).toBe(false)
  })
  it('PATCH with an empty title is 400', async () => {
    const t = await (await post({ title: 'x' })).json()
    expect((await patch(t.id, { title: '' })).status).toBe(400)
  })
  it('DELETE returns 204 and removes it', async () => {
    const t = await (await post({ title: 'x' })).json()
    const res = await app.request(`/api/todos/${t.id}`, {
      method: 'DELETE',
      headers: auth,
    })
    expect(res.status).toBe(204)
    expect(store.list()).toEqual([])
  })
  it('404 {error} for a missing id on PATCH and DELETE', async () => {
    const p = await patch('nope', { done: true })
    expect(p.status).toBe(404)
    expect(typeof (await p.json()).error).toBe('string')
    const d = await app.request('/api/todos/nope', {
      method: 'DELETE',
      headers: auth,
    })
    expect(d.status).toBe(404)
    expect(typeof (await d.json()).error).toBe('string')
  })
})
