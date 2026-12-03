import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { MemoryTodoStore } from './store.js'

const token = process.env.TODO_API_TOKEN
if (!token) throw new Error('TODO_API_TOKEN is not set')

const app = createApp(new MemoryTodoStore(), {
  token,
  auth0: {
    domain: process.env.AUTH0_DOMAIN ?? '',
    audience: process.env.AUTH0_AUDIENCE ?? '',
  }, // placeholders until a later unit's readConfig
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? '', // placeholder until a later unit
})

serve(
  {
    fetch: app.fetch,
    port: 3000,
  },
  (info) => {
    console.log(`Server is running on http://localhost:${info.port}`)
  },
)
