import { Hono } from 'hono'
import { bearerAuth } from 'hono/bearer-auth'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type TodoStore, ValidationError } from './store.js'
import { TodoPage } from './ui.js'

const createSchema = z.object({
  title: z.string(),
  dueDate: z.string().optional(),
})
const patchSchema = z.object({
  title: z.string().optional(),
  done: z.boolean().optional(),
  dueDate: z.string().nullable().optional(),
})

export function createApp(
  store: TodoStore,
  opts: {
    token: string // /api/* static bearer
    auth0: { domain: string; audience: string } // /mcp JWT
    publicBaseUrl: string // public origin, no trailing slash; used in the metadata and WWW-Authenticate
    today?: () => string // YYYY-MM-DD, default: UTC date; tests fix it
  },
): Hono {
  const app = new Hono()
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse()
    if (err instanceof ValidationError)
      return c.json({ error: err.message }, 400)
    return c.json({ error: 'internal error' }, 500)
  })
  app.use('/api/*', bearerAuth({ token: opts.token }))

  const today = opts.today ?? (() => new Date().toISOString().slice(0, 10))
  app.get('/', (c) => c.html(TodoPage({ todos: store.list(), today: today() })))
  app.post('/todos', async (c) => {
    const body = await c.req.parseBody()
    const dueDate =
      typeof body.dueDate === 'string' && body.dueDate !== ''
        ? body.dueDate
        : undefined
    try {
      store.add({
        title: typeof body.title === 'string' ? body.title : '',
        dueDate,
      })
    } catch (e) {
      if (e instanceof ValidationError) return c.text(e.message, 400)
      throw e
    }
    return c.redirect('/', 303)
  })
  app.post('/todos/:id/toggle', (c) => {
    const todo = store.list().find((t) => t.id === c.req.param('id'))
    if (!todo) return c.text('todo not found', 404)
    store.update(todo.id, { done: !todo.done })
    return c.redirect('/', 303)
  })
  app.post('/todos/:id/delete', (c) =>
    store.remove(c.req.param('id'))
      ? c.redirect('/', 303)
      : c.text('todo not found', 404),
  )

  app.post('/api/todos', async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch (e) {
      return c.json(
        { error: e instanceof Error ? e.message : 'invalid JSON' },
        400,
      )
    }
    const parsed = createSchema.safeParse(body)
    if (!parsed.success) return c.json({ error: parsed.error.message }, 400)
    return c.json(store.add(parsed.data), 201)
  })

  app.get('/api/todos', (c) => c.json(store.list()))

  app.patch('/api/todos/:id', async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch (e) {
      return c.json(
        { error: e instanceof Error ? e.message : 'invalid JSON' },
        400,
      )
    }
    const parsed = patchSchema.safeParse(body)
    if (!parsed.success) return c.json({ error: parsed.error.message }, 400)
    const todo = store.update(c.req.param('id'), parsed.data)
    return todo ? c.json(todo) : c.json({ error: 'todo not found' }, 404)
  })

  app.delete('/api/todos/:id', (c) =>
    store.remove(c.req.param('id'))
      ? c.body(null, 204)
      : c.json({ error: 'todo not found' }, 404),
  )

  return app
}
