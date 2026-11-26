# json-row-storage

`json-row-storage` is a small Node.js package for saving rows in a JSON file. The app developer creates or opens a store by providing a file path and a schema. The package creates the JSON file when it does not exist and checks that later opens use the same schema.

Each row must contain the declared fields with the declared types. The package assigns every row an ID and creation and update timestamps.

## Requirements

- Node.js 18 or newer
- JavaScript ES modules

## Install

When published to npm:

```sh
npm install json-row-storage
```

To work with a local checkout from another project, install it by path:

```sh
npm install ../path-to-json-row-storage
```

## Create or open a store

```js
import { createStore } from 'json-row-storage';

const todos = await createStore({
  file: './data/todos.json',
  fields: {
    task: 'string',
    done: 'boolean',
    priority: 'number'
  }
});
```

`createStore` is asynchronous. It creates parent directories and the JSON file if needed. The file contains the schema and an initially empty `records` array. If a file already exists, its schema must match the supplied fields and their types.

Supported field types are `string`, `number`, and `boolean`. Field names `id`, `createdAt`, and `updatedAt` are reserved because the package adds those values to every row. Rows must include every declared field, and extra fields are rejected.

## Add and read rows

```js
const todo = await todos.add({
  task: 'Buy groceries',
  done: false,
  priority: 2
});

const rows = await todos.getAll();
const sameTodo = await todos.getById(todo.id);
```

`add(values)` returns the new row, including its generated `id`, `createdAt`, and `updatedAt`. `getAll()` returns all rows in stored order. `getById(id)` returns the matching row or `null`.

## Update a row

```js
const updatedTodo = await todos.update(todo.id, {
  done: true
});
```

`update(id, changes)` applies one or more supplied fields and leaves the other values unchanged. It returns the updated row or `null` when the ID is not found. `updatedAt` is refreshed automatically; `createdAt` stays the same. An update must contain at least one declared field.

## Delete a row

```js
const removed = await todos.remove(todo.id);
```

`remove(id)` returns `true` if a row was removed and `false` if its ID was not found.

## Limit the number of stored rows

`maxRecords` is optional. When provided, it must be a positive integer. The store keeps the newest rows up to that limit and removes the oldest rows when the limit is exceeded.

```js
const recentEvents = await createStore({
  file: './data/events.json',
  fields: {
    event: 'string',
    category: 'string'
  },
  maxRecords: 50
});
```

If an existing file already has more rows than the configured limit, opening the store trims it to the newest rows. This removal is permanent. Omit `maxRecords` to retain all rows.

## Errors and limitations

Invalid schemas, missing or extra row fields, incorrect field types, and malformed JSON produce a `StoreError` (exported from the package). File-system errors are also passed to the caller.

This package is intended for small local data files and a single Node.js process. It is not a database server and does not coordinate simultaneous writes from multiple processes.
