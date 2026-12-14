import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { publicCatalog, validateSnapshot, type NationwideCatalog } from './catalog-model.js';

// Stage both views before replacing either. Every reader sees a complete JSON file;
// a failed second replacement restores the previous pair, rather than publishing a partial sync.
export function publishCatalog(backendPath: string, publicPath: string, value: NationwideCatalog, rename = renameSync) {
  validateSnapshot(value.nationwide);
  const values = [JSON.stringify(value), JSON.stringify(publicCatalog(value.nationwide))];
  const paths = [backendPath, publicPath], previous = paths.map(p => existsSync(p) ? readFileSync(p) : undefined);
  let replaced = 0;
  try {
    paths.forEach((p, i) => writeFileSync(p + '.tmp', values[i]));
    paths.forEach(p => { rename(p + '.tmp', p); replaced++; });
  } catch (error) {
    for (let i = 0; i < replaced; i++) {
      const backup = previous[i];
      if (backup) { writeFileSync(paths[i] + '.restore', backup); renameSync(paths[i] + '.restore', paths[i]); }
      else if (existsSync(paths[i])) unlinkSync(paths[i]);
    }
    for (const p of paths) if (existsSync(p + '.tmp')) unlinkSync(p + '.tmp');
    throw error;
  }
}
