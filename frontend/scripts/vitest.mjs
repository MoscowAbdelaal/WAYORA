// Starts Vitest from the real (case-correct) path of this project.
// On Windows, a terminal opened at `d:\...` while files resolve to `D:\...` makes Vitest load two copies of itself,
// and every suite fails with "Vitest failed to find the current suite". Elsewhere this is a plain pass-through.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = realpathSync.native(join(dirname(fileURLToPath(import.meta.url)), '..'));
const vitestCli = join(projectRoot, 'node_modules', 'vitest', 'vitest.mjs');
const { status } = spawnSync(process.execPath, [vitestCli, ...process.argv.slice(2)], { cwd: projectRoot, stdio: 'inherit' });
process.exit(status ?? 1);
