import { mkdir, readFile, readdir, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve, dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
/** @implements {import('./store.mjs').Store} */
export class JsonStore {
  #tail = Promise.resolve();
  #writes = new Set();
  constructor(directory) {
    this.directory = resolve(directory);
  }
  path(key) {
    if (
      typeof key !== 'string' ||
      !key.endsWith('.json') ||
      key.includes('\\') ||
      key.includes(':') ||
      key.includes('\0') ||
      key.split('/').some((s) => !s || s === '.' || s === '..')
    )
      throw Error('Invalid Store key.');
    return join(this.directory, key);
  }
  async read(key) {
    try {
      return await readFile(this.path(key), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  write(key, json, { beforeCommit = async () => {} } = {}) {
    const operation = (async () => {
      const target = this.path(key),
        directory = dirname(target);
      if (typeof json !== 'string') throw Error('Store values must be JSON text.');
      const stem = basename(target, '.json');
      const temporary = join(directory, `.${stem}-${randomUUID()}.tmp`);
      try {
        await mkdir(directory, { recursive: true });
        await writeFile(temporary, json, { flag: 'wx', mode: 0o600 });
        await beforeCommit();
        await rename(temporary, target);
      } finally {
        await unlink(temporary).catch(() => {});
      }
    })();
    this.#writes.add(operation);
    operation.then(
      () => this.#writes.delete(operation),
      () => this.#writes.delete(operation),
    );
    return operation;
  }
  async list(prefix, _options = {}) {
    if (typeof prefix !== 'string' || (prefix && !prefix.endsWith('/')))
      throw Error('Invalid Store prefix.');
    this.path(prefix + 'probe.json');
    try {
      return (await readdir(join(this.directory, prefix)))
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => prefix + name);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }
  exclusive(operation) {
    const result = this.#tail.then(operation);
    this.#tail = result.catch(() => {});
    return result;
  }
  async flush() {
    await this.#tail;
    while (this.#writes.size) await Promise.all([...this.#writes]);
  }
}
