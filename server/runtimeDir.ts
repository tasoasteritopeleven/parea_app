import path from 'node:path';

/**
 * Where the server keeps its SQLite files. `RUNTIME_DATA_DIR` lets tests and
 * deployments use their own folder (e.g. a mounted volume) instead of
 * `data/runtime` in the working directory.
 */
export function runtimeDir(): string {
  return process.env.RUNTIME_DATA_DIR ? path.resolve(process.env.RUNTIME_DATA_DIR) : path.join(process.cwd(), 'data', 'runtime');
}
