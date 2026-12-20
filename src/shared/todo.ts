// Liste du widget To-do (data/todo.json, ou todo-<profil>.json « propre au profil »). Partagée
// avec le processus principal (outil taches du compagnon).

export interface Task {
  id: string
  text: string
  done: boolean
}

export interface TodoList {
  tasks: Task[]
}

export const MAX_TASKS = 200
export const MAX_TASK_TEXT = 300

export function parseTodo(raw: unknown): TodoList {
  const items = (raw as { tasks?: unknown } | null)?.tasks
  const tasks = Array.isArray(items)
    ? items
        .filter(
          (t): t is Task =>
            typeof t?.id === 'string' && typeof t.text === 'string' && typeof t.done === 'boolean'
        )
        .slice(0, MAX_TASKS)
        .map(({ id, text, done }) => ({ id, text: text.slice(0, MAX_TASK_TEXT), done }))
    : []
  return { tasks }
}
