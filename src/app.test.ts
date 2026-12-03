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

const form = (data: Record<string, string>) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(data).toString(),
})

describe('Web UI', () => {
  it('needs no token and renders the Ionic head tags and layout', async () => {
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    const cdn = 'https://cdn.jsdelivr.net/npm/@ionic/core@9.0.15'
    expect(html).toMatch(
      new RegExp(
        `<script[^>]*type="module"[^>]*src="${cdn}/dist/ionic/ionic.esm.js"`,
      ),
    )
    expect(html).toMatch(
      new RegExp(`<script[^>]*nomodule[^>]*src="${cdn}/dist/ionic/ionic.js"`),
    )
    expect(html).toMatch(
      new RegExp(
        `<link[^>]*rel="stylesheet"[^>]*href="${cdn}/css/ionic.bundle.css"`,
      ),
    )
    for (const tag of [
      'ion-app',
      'ion-header',
      'ion-toolbar',
      'ion-title',
      'ion-content',
      'ion-list',
    ]) {
      expect(html).toContain(`<${tag}`)
    }
  })

  it('renders one ion-item with ion-label per todo, escaping the title', async () => {
    store.add({ title: '<script>alert(1)</script>' })
    store.add({ title: 'second' })
    const html = await (await app.request('/')).text()
    expect(html.match(/<ion-item/g)).toHaveLength(2)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)')
    expect(html.indexOf('&lt;script&gt;')).toBeLessThan(html.indexOf('second'))
  })

  it('the add form posts to /todos with ion-input, ion-datetime and a submit button', async () => {
    const html = await (await app.request('/')).text()
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/todos"/)
    expect(html).toMatch(/<ion-input[^>]*name="title"/)
    expect(html).toMatch(/<ion-datetime[^>]*name="dueDate"/)
    expect(html).toMatch(/<ion-datetime[^>]*presentation="date"/)
    expect(html).toMatch(/<ion-button[^>]*type="submit"/)
  })

  it('POST /todos adds a todo with a due date and redirects to / (303)', async () => {
    const res = await app.request(
      '/todos',
      form({ title: 'milk', dueDate: '2026-12-31' }),
    )
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('/')
    expect(store.list()).toMatchObject([
      { title: 'milk', dueDate: '2026-12-31' },
    ])
  })

  it.each([
    ['missing', { title: 'a' }],
    ['empty', { title: 'a', dueDate: '' }],
  ])(
    'POST /todos with a %s dueDate creates a todo without one',
    async (_n, data) => {
      expect((await app.request('/todos', form(data))).status).toBe(303)
      expect('dueDate' in store.list()[0]).toBe(false)
    },
  )

  it('POST /todos with an empty title is 400 and adds nothing; a bad dueDate too', async () => {
    expect((await app.request('/todos', form({ title: '' }))).status).toBe(400)
    expect(
      (await app.request('/todos', form({ title: 'a', dueDate: '2026-02-30' })))
        .status,
    ).toBe(400)
    expect(store.list()).toEqual([])
  })

  it('shows the due date', async () => {
    store.add({ title: 'milk', dueDate: '2026-12-31' })
    expect(await (await app.request('/')).text()).toContain('due 2026-12-31')
  })

  it('toggle form flips done on the server whatever the form posts, then redirects', async () => {
    const t = store.add({ title: 'a' })
    const html = await (await app.request('/')).text()
    expect(html).toMatch(
      new RegExp(`<form[^>]*method="post"[^>]*action="/todos/${t.id}/toggle"`),
    )
    expect(html).toMatch(/<ion-checkbox[^>]*disabled/)
    const r1 = await app.request(`/todos/${t.id}/toggle`, form({ done: 'on' }))
    expect(r1.status).toBe(303)
    expect(r1.headers.get('location')).toBe('/')
    expect(store.list()[0].done).toBe(true)
    await app.request(`/todos/${t.id}/toggle`, form({ done: 'on' }))
    expect(store.list()[0].done).toBe(false)
    await app.request(`/todos/${t.id}/toggle`, { method: 'POST' })
    expect(store.list()[0].done).toBe(true)
    expect(await (await app.request('/')).text()).toMatch(
      /<ion-checkbox[^>]*checked/,
    )
  })

  it('delete form removes the todo and redirects', async () => {
    const t = store.add({ title: 'a' })
    expect(await (await app.request('/')).text()).toContain(
      `action="/todos/${t.id}/delete"`,
    )
    const res = await app.request(`/todos/${t.id}/delete`, { method: 'POST' })
    expect(res.status).toBe(303)
    expect(store.list()).toEqual([])
  })

  it('toggle and delete of a missing id are 404', async () => {
    expect(
      (await app.request('/todos/nope/toggle', { method: 'POST' })).status,
    ).toBe(404)
    expect(
      (await app.request('/todos/nope/delete', { method: 'POST' })).status,
    ).toBe(404)
  })

  describe('overdue badge (today is fixed at 2026-12-03)', () => {
    const badge = '<ion-badge color="danger">overdue</ion-badge>'
    it('shows for a past due, not-done todo', async () => {
      store.add({ title: 'a', dueDate: '2026-12-02' })
      expect(await (await app.request('/')).text()).toContain(badge)
    })
    it.each([
      ['due today', () => store.add({ title: 'a', dueDate: '2026-12-03' })],
      ['no due date', () => store.add({ title: 'a' })],
      [
        'done',
        () => {
          const t = store.add({ title: 'a', dueDate: '2026-12-02' })
          store.update(t.id, { done: true })
        },
      ],
    ])('does not show when %s', async (_n, setup) => {
      setup()
      expect(await (await app.request('/')).text()).not.toContain('overdue')
    })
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
