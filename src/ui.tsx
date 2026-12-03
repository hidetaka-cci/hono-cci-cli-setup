import type { Todo } from './store.js'

const cdn = 'https://cdn.jsdelivr.net/npm/@ionic/core@9.0.15'

export function TodoPage({ todos, today }: { todos: Todo[]; today: string }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>TODO</title>
        <script type="module" src={`${cdn}/dist/ionic/ionic.esm.js`} />
        <script nomodule src={`${cdn}/dist/ionic/ionic.js`} />
        <link rel="stylesheet" href={`${cdn}/css/ionic.bundle.css`} />
      </head>
      <body>
        <ion-app>
          <ion-header>
            <ion-toolbar>
              <ion-title>TODO</ion-title>
            </ion-toolbar>
          </ion-header>
          <ion-content>
            <form method="post" action="/todos">
              <ion-input name="title" label="Title" />
              <ion-datetime name="dueDate" presentation="date" />
              <ion-button type="submit">Add</ion-button>
            </form>
            <ion-list>
              {todos.map((todo) => (
                <ion-item>
                  <ion-label>
                    {todo.title}
                    {todo.dueDate && <p>due {todo.dueDate}</p>}
                  </ion-label>
                  {!todo.done &&
                    todo.dueDate !== undefined &&
                    todo.dueDate < today && (
                      <ion-badge color="danger">overdue</ion-badge>
                    )}
                  <form method="post" action={`/todos/${todo.id}/toggle`}>
                    <ion-checkbox disabled checked={todo.done} />
                    <ion-button type="submit">toggle</ion-button>
                  </form>
                  <form method="post" action={`/todos/${todo.id}/delete`}>
                    <ion-button type="submit">delete</ion-button>
                  </form>
                </ion-item>
              ))}
            </ion-list>
          </ion-content>
        </ion-app>
      </body>
    </html>
  )
}
