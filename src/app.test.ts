import { sign } from 'hono/jwt'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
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

describe('/mcp', () => {
  const iss = `https://${opts.auth0.domain}/`
  const jwksUrl = `${iss}.well-known/jwks.json`
  const rsa = {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  }
  let privateJwk: JsonWebKey
  const realFetch = globalThis.fetch

  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])
    // hono's sign() puts privateKey.kid into the JWT header
    privateJwk = {
      ...(await crypto.subtle.exportKey('jwk', pair.privateKey)),
      kid: 'k1',
    }
    const publicJwk = {
      ...(await crypto.subtle.exportKey('jwk', pair.publicKey)),
      kid: 'k1',
      alg: 'RS256',
      use: 'sig',
    }
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input instanceof Request ? input.url : input) === jwksUrl
          ? Response.json({ keys: [publicJwk] })
          : realFetch(input, init),
    )
  })
  afterAll(() => vi.unstubAllGlobals())

  const now = () => Math.floor(Date.now() / 1000)
  const token = (over: Record<string, unknown> = {}) =>
    sign(
      {
        iss,
        aud: opts.auth0.audience,
        sub: 'u1',
        iat: now(),
        exp: now() + 300,
        ...over,
      },
      privateJwk as never,
      'RS256',
    )

  const rpc = async (method: string, params: unknown, bearer?: string) => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const text = await res.text()
    const data = res.headers.get('content-type')?.includes('event-stream')
      ? text
          .split('\n')
          .find((l) => l.startsWith('data: '))
          ?.slice(6)
      : text
    let body:
      | {
          result: {
            tools: { name: string }[]
            content: { text: string }[]
            isError?: boolean
          }
        }
      | undefined
    try {
      body = data ? JSON.parse(data) : undefined
    } catch {
      body = undefined // non-JSON (e.g. a 401 'Unauthorized' body)
    }
    return { res, body }
  }
  const call = async (name: string, args: unknown) => {
    const { body } = await rpc(
      'tools/call',
      { name, arguments: args },
      await token(),
    )
    return {
      ...body.result,
      json: () => JSON.parse(body.result.content[0].text),
    }
  }

  describe('/mcp auth', () => {
    const attempt = (bearer?: string) =>
      rpc('tools/call', { name: 'add_todo', arguments: { title: 'x' } }, bearer)

    it('a valid JWT runs the tools', async () => {
      const { res, body } = await rpc('tools/list', {}, await token())
      expect(res.status).toBe(200)
      expect(
        body.result.tools.map((t: { name: string }) => t.name).sort(),
      ).toEqual(['add_todo', 'delete_todo', 'list_todos', 'update_todo'])
    })

    it.each([
      ['missing', async () => undefined],
      ['not a JWT', async () => 'garbage'],
      ['expired', async () => token({ exp: now() - 60 })],
      [
        'wrong audience',
        async () => token({ aud: 'https://other.example.com' }),
      ],
      ['wrong issuer', async () => token({ iss: 'https://evil.auth0.com/' })],
      ['the TODO_API_TOKEN', async () => 's3cret'],
    ])('401 for %s and the store is untouched', async (_n, make) => {
      const { res } = await attempt(await make())
      expect(res.status).toBe(401)
      expect(store.list()).toEqual([])
    })

    it('401 for a JWT signed by another key', async () => {
      const other = await crypto.subtle.generateKey(rsa, true, [
        'sign',
        'verify',
      ])
      const bad = await sign(
        { iss, aud: opts.auth0.audience, exp: now() + 300 },
        {
          ...(await crypto.subtle.exportKey('jwk', other.privateKey)),
          kid: 'k1',
        } as never,
        'RS256',
      )
      expect((await attempt(bad)).res.status).toBe(401)
      expect(store.list()).toEqual([])
    })

    const header = `Bearer resource_metadata="${opts.publicBaseUrl}/.well-known/oauth-protected-resource"`

    it.each([
      ['missing', async () => undefined],
      ['not a JWT', async () => 'garbage'],
      ['expired', async () => token({ exp: now() - 60 })],
      [
        'wrong audience',
        async () => token({ aud: 'https://other.example.com' }),
      ],
      ['wrong issuer', async () => token({ iss: 'https://evil.auth0.com/' })],
      ['the TODO_API_TOKEN', async () => 's3cret'],
    ])(
      'the 401 for %s carries WWW-Authenticate with the metadata URL',
      async (_n, make) => {
        const { res } = await rpc('tools/list', {}, await make())
        expect(res.status).toBe(401)
        expect(res.headers.get('www-authenticate')).toBe(header)
      },
    )

    it('a 200 from /mcp has no WWW-Authenticate', async () => {
      const { res } = await rpc('tools/list', {}, await token())
      expect(res.headers.get('www-authenticate')).toBeNull()
    })

    describe('GET /.well-known/oauth-protected-resource', () => {
      it('returns the RFC 9728 body with no token', async () => {
        const res = await app.request('/.well-known/oauth-protected-resource')
        expect(res.status).toBe(200)
        expect(res.headers.get('content-type')).toContain('application/json')
        expect(await res.json()).toEqual({
          resource: 'https://todo.example.com/mcp',
          authorization_servers: ['https://acme.auth0.com/'],
          bearer_methods_supported: ['header'],
        })
      })
      it('/api still needs its token and the UI none', async () => {
        expect((await app.request('/api/todos')).status).toBe(401)
        expect((await app.request('/')).status).toBe(200)
      })
    })

    it('/api and the UI are unaffected by the JWT guard', async () => {
      expect((await app.request('/api/todos')).status).toBe(401)
      expect((await app.request('/')).status).toBe(200)
    })
  })

  describe('/mcp tools', () => {
    it('add_todo with a dueDate, then list_todos', async () => {
      const added = await call('add_todo', {
        title: 'milk',
        dueDate: '2026-12-01',
      })
      expect(added.isError).toBeFalsy()
      expect(added.json()).toMatchObject({
        title: 'milk',
        done: false,
        dueDate: '2026-12-01',
      })
      expect((await call('list_todos', {})).json()).toEqual(store.list())
    })
    it('add_todo without a dueDate has no dueDate key', async () => {
      expect('dueDate' in (await call('add_todo', { title: 'a' })).json()).toBe(
        false,
      )
    })
    it('update_todo sets done, keeps dueDate, and null clears it', async () => {
      const t = store.add({ title: 'a', dueDate: '2026-12-01' })
      expect(
        (await call('update_todo', { id: t.id, done: true })).json(),
      ).toMatchObject({ done: true, dueDate: '2026-12-01' })
      expect(
        'dueDate' in
          (await call('update_todo', { id: t.id, dueDate: null })).json(),
      ).toBe(false)
    })
    it('delete_todo removes it', async () => {
      const t = store.add({ title: 'a' })
      expect((await call('delete_todo', { id: t.id })).isError).toBeFalsy()
      expect(store.list()).toEqual([])
    })
    it.each(['update_todo', 'delete_todo'])(
      '%s with a missing id is an isError result',
      async (name) => {
        const r = await call(name, { id: 'nope', done: true })
        expect(r.isError).toBe(true)
      },
    )
    it('an invalid dueDate string is an isError result and the store is unchanged', async () => {
      const t = store.add({ title: 'a', dueDate: '2026-12-31' })
      const before = store.list()
      expect(
        (await call('add_todo', { title: 'x', dueDate: '2026-02-30' })).isError,
      ).toBe(true)
      expect(
        (await call('update_todo', { id: t.id, dueDate: '12/31/2026' }))
          .isError,
      ).toBe(true)
      expect(store.list()).toEqual(before)
    })
    it('an empty title is an isError result', async () => {
      expect((await call('add_todo', { title: '' })).isError).toBe(true)
    })
  })
})
