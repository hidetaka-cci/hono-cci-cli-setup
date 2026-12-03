import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { type TodoStore, ValidationError } from './store.js'

type ToolResult = {
  content: { type: 'text'; text: string }[]
  isError?: true
}
const ok = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
})
const fail = (message: string): ToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }],
})
const run = (fn: () => ToolResult): ToolResult => {
  try {
    return fn()
  } catch (e) {
    if (e instanceof ValidationError) return fail(e.message)
    throw e
  }
}

const dueDate = z.string().describe('YYYY-MM-DD')

export function buildMcpServer(store: TodoStore): McpServer {
  const server = new McpServer({ name: 'todo', version: '1.0.0' })

  server.registerTool(
    'list_todos',
    { description: 'List all todos', inputSchema: {} },
    () => run(() => ok(store.list())),
  )
  server.registerTool(
    'add_todo',
    {
      description: 'Add a todo',
      inputSchema: { title: z.string(), dueDate: dueDate.optional() },
    },
    (args) => run(() => ok(store.add(args))),
  )
  server.registerTool(
    'update_todo',
    {
      description: 'Update a todo; dueDate null clears the due date',
      inputSchema: {
        id: z.string(),
        title: z.string().optional(),
        done: z.boolean().optional(),
        dueDate: dueDate.nullable().optional(),
      },
    },
    ({ id, ...patch }) =>
      run(() => {
        const todo = store.update(id, patch)
        return todo ? ok(todo) : fail('todo not found')
      }),
  )
  server.registerTool(
    'delete_todo',
    { description: 'Delete a todo', inputSchema: { id: z.string() } },
    ({ id }) =>
      run(() =>
        store.remove(id) ? ok({ deleted: true }) : fail('todo not found'),
      ),
  )
  return server
}
