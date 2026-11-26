import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const fieldTypes = new Set(['string', 'number', 'boolean']);
const reservedFields = new Set(['id', 'createdAt', 'updatedAt']);

export class StoreError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StoreError';
  }
}

/** Create a new JSON store or open an existing store with the same schema. */
export async function createStore({ file, fields, maxRecords } = {}) {
  if (typeof file !== 'string' || file.trim() === '') {
    throw new StoreError('"file" must be a non-empty path.');
  }
  validateFields(fields);
  if (maxRecords !== undefined && (!Number.isInteger(maxRecords) || maxRecords < 1)) {
    throw new StoreError('"maxRecords" must be a positive integer when provided.');
  }

  const schema = { fields: { ...fields } };
  await mkdir(dirname(file), { recursive: true });

  try {
    const existing = parseState(await readFile(file, 'utf8'));
    if (!sameSchema(existing.schema, schema)) {
      throw new StoreError(`The store at "${file}" was created with a different schema.`);
    }
    if (maxRecords !== undefined && existing.records.length > maxRecords) {
      existing.records.splice(0, existing.records.length - maxRecords);
      await saveState(file, existing);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await saveState(file, { schema, records: [] });
  }

  let queue = Promise.resolve();
  const serialize = (operation) => {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  };

  return {
    file,
    fields: { ...fields },

    async add(values) {
      validateRecord(values, fields);
      return serialize(async () => {
        const state = await loadState(file, schema);
        const timestamp = new Date().toISOString();
        const row = { id: randomUUID(), ...values, createdAt: timestamp, updatedAt: timestamp };
        state.records.push(row);
        if (maxRecords !== undefined && state.records.length > maxRecords) {
          state.records.splice(0, state.records.length - maxRecords);
        }
        await saveState(file, state);
        return { ...row };
      });
    },

    async getAll() {
      const state = await loadState(file, schema);
      return state.records.map((row) => ({ ...row }));
    },

    async getById(id) {
      const state = await loadState(file, schema);
      const row = state.records.find((item) => item.id === id);
      return row ? { ...row } : null;
    },

    async update(id, changes) {
      validateChanges(changes, fields);
      return serialize(async () => {
        const state = await loadState(file, schema);
        const index = state.records.findIndex((row) => row.id === id);
        if (index === -1) return null;
        const row = {
          ...state.records[index],
          ...changes,
          id,
          createdAt: state.records[index].createdAt,
          updatedAt: new Date().toISOString()
        };
        state.records[index] = row;
        await saveState(file, state);
        return { ...row };
      });
    },

    async remove(id) {
      return serialize(async () => {
        const state = await loadState(file, schema);
        const index = state.records.findIndex((row) => row.id === id);
        if (index === -1) return false;
        state.records.splice(index, 1);
        await saveState(file, state);
        return true;
      });
    }
  };
}

function validateFields(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || Object.keys(fields).length === 0) {
    throw new StoreError('"fields" must be a non-empty object of names and types.');
  }
  for (const [name, type] of Object.entries(fields)) {
    if (!name.trim()) throw new StoreError('Field names cannot be empty.');
    if (reservedFields.has(name)) throw new StoreError(`"${name}" is reserved by the store.`);
    if (!fieldTypes.has(type)) {
      throw new StoreError(`Field "${name}" must have type string, number, or boolean.`);
    }
  }
}

function parseState(contents) {
  let state;
  try {
    state = JSON.parse(contents);
  } catch {
    throw new StoreError('The JSON file is not valid JSON.');
  }
  if (!state || !state.schema || !Array.isArray(state.records)) {
    throw new StoreError('The JSON file does not contain a valid storage structure.');
  }
  return state;
}

function sameSchema(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validateRecord(values, fields) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new StoreError('A row must be an object.');
  }
  for (const [name, type] of Object.entries(fields)) {
    if (!Object.hasOwn(values, name)) throw new StoreError(`Missing field "${name}".`);
    if (typeof values[name] !== type || (type === 'number' && !Number.isFinite(values[name]))) {
      throw new StoreError(`Field "${name}" must be a ${type}.`);
    }
  }
  for (const name of Object.keys(values)) {
    if (!Object.hasOwn(fields, name)) throw new StoreError(`Unknown field "${name}".`);
  }
}

function validateChanges(changes, fields) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) || Object.keys(changes).length === 0) {
    throw new StoreError('Updates must contain at least one field.');
  }
  for (const [name, value] of Object.entries(changes)) {
    if (!Object.hasOwn(fields, name)) throw new StoreError(`Unknown field "${name}".`);
    const type = fields[name];
    if (typeof value !== type || (type === 'number' && !Number.isFinite(value))) {
      throw new StoreError(`Field "${name}" must be a ${type}.`);
    }
  }
}

async function loadState(file, schema) {
  const state = parseState(await readFile(file, 'utf8'));
  if (!sameSchema(state.schema, schema)) {
    throw new StoreError(`The store at "${file}" was created with a different schema.`);
  }
  return state;
}

async function saveState(file, state) {
  const temporaryFile = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(temporaryFile, file);
  } catch (error) {
    const { unlink } = await import('node:fs/promises');
    await unlink(temporaryFile).catch(() => {});
    throw error;
  }
}
