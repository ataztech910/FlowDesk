import { JsonStore } from './json-store.mjs';
import { assertStore } from './store.mjs';
import { randomUUID } from 'node:crypto';
import { librarySchema, RepositoryError } from './contracts.mjs';

export class Repository {
  constructor(directory, { beforeRename = async () => {}, store = new JsonStore(directory) } = {}) {
    this.directory = directory;
    this.store = assertStore(store);
    this.beforeRename = beforeRename;
  }
  async read() {
    let raw;
    try {
      raw = await this.store.read('library.json');
      if (raw === null) return { personas: [], workflows: [] };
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
    return this.store.exclusive(operation);
  }
  transaction(update) {
    return this.exclusive(async () => {
      const library = await this.read();
      const result = update(library);
      const validated = librarySchema.parse(library);
      try {
        await this.store.write('library.json', JSON.stringify(validated, null, 2), {
          beforeCommit: this.beforeRename,
        });
      } catch {
        throw new RepositoryError('storage-failure', 'The library could not be saved.');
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
