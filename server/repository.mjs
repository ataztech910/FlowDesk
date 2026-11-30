import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { librarySchema, RepositoryError } from './contracts.mjs';

export class Repository {
  #tail = Promise.resolve();
  constructor(directory, { beforeRename = async () => {} } = {}) {
    this.directory = directory;
    this.beforeRename = beforeRename;
  }
  async read() {
    let raw;
    try {
      raw = await readFile(join(this.directory, 'library.json'), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return { personas: [], workflows: [] };
      throw new RepositoryError('storage-failure', 'The library could not be read.');
    }
    try {
      return librarySchema.parse(JSON.parse(raw));
    } catch {
      throw new RepositoryError('invalid-stored-data', 'Stored library data is invalid.');
    }
  }
  // Serialize the whole transaction; a rejected operation must not poison the queue.
  exclusive(operation) {
    const result = this.#tail.then(operation);
    this.#tail = result.catch(() => {});
    return result;
  }
  transaction(update) {
    return this.exclusive(async () => {
      const library = await this.read();
      const result = update(library);
      const validated = librarySchema.parse(library);
      const temporary = join(this.directory, `.library-${randomUUID()}.tmp`);
      try {
        await mkdir(this.directory, { recursive: true });
        await writeFile(temporary, JSON.stringify(validated, null, 2), { flag: 'wx', mode: 0o600 });
        await this.beforeRename();
        await rename(temporary, join(this.directory, 'library.json'));
      } catch {
        throw new RepositoryError('storage-failure', 'The library could not be saved.');
      } finally {
        await unlink(temporary).catch(() => {});
      }
      return result;
    });
  }
  savePersona(persona) {
    return this.transaction((library) => {
      library.personas = [...library.personas.filter((item) => item.id !== persona.id), persona];
      return persona;
    });
  }
  saveWorkflow(draft) {
    return this.transaction((library) => {
      const saved = { draft, revision: randomUUID() };
      library.workflows = [
        ...library.workflows.filter((item) => item.draft.id !== draft.id),
        saved,
      ];
      return saved;
    });
  }
}
