export type Todo = {
  id: string
  title: string
  done: boolean
  createdAt: string
  dueDate?: string
}

export class ValidationError extends Error {}

export interface TodoStore {
  list(): Todo[]
  add(input: { title: string; dueDate?: string }): Todo // throws ValidationError
  update(
    id: string,
    patch: { title?: string; done?: boolean; dueDate?: string | null },
  ): Todo | undefined // throws ValidationError; null clears dueDate
  remove(id: string): boolean
}

function checkTitle(title: unknown): string {
  if (typeof title !== 'string' || title.trim() === '') {
    throw new ValidationError('title must be a non-empty string')
  }
  return title
}

export function checkDueDate(d: unknown): string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    throw new ValidationError('dueDate must be a date in YYYY-MM-DD form')
  }
  const parsed = new Date(`${d}T00:00:00Z`)
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== d
  ) {
    throw new ValidationError(`dueDate ${d} is not a real calendar date`)
  }
  return d
}

export class MemoryTodoStore implements TodoStore {
  private todos: Todo[] = []

  list(): Todo[] {
    return this.todos.map((t) => ({ ...t }))
  }

  add(input: { title: string; dueDate?: string }): Todo {
    const title = checkTitle(input.title)
    const dueDate =
      input.dueDate === undefined ? undefined : checkDueDate(input.dueDate)
    const todo: Todo = {
      id: crypto.randomUUID(),
      title,
      done: false,
      createdAt: new Date().toISOString(),
    }
    if (dueDate !== undefined) todo.dueDate = dueDate
    this.todos.push(todo)
    return { ...todo }
  }

  update(
    id: string,
    patch: { title?: string; done?: boolean; dueDate?: string | null },
  ): Todo | undefined {
    const todo = this.todos.find((t) => t.id === id)
    if (!todo) return undefined
    const title =
      patch.title === undefined ? undefined : checkTitle(patch.title)
    const dueDate =
      patch.dueDate === undefined || patch.dueDate === null
        ? patch.dueDate
        : checkDueDate(patch.dueDate)
    if (title !== undefined) todo.title = title
    if (patch.done !== undefined) todo.done = patch.done
    if (dueDate === null) delete todo.dueDate
    else if (dueDate !== undefined) todo.dueDate = dueDate
    return { ...todo }
  }

  remove(id: string): boolean {
    const i = this.todos.findIndex((t) => t.id === id)
    if (i < 0) return false
    this.todos.splice(i, 1)
    return true
  }
}
