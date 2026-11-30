/**
 * Starts the guided terminal search console. Registers the project module hook first, so the
 * console can import the shared `@lib` modules with plain Node.
 */
import './project-modules.mjs';

await import('./search-console.mjs');
