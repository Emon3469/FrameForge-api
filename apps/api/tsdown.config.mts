import { defineConfig } from 'tsdown';
import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

const libs = [
  'admin',
  'auth',
  'config',
  'database',
  'inventory',
  'logger',
  'orders',
  'review',
  'shared',
  'utils',
];

const workspaceAlias: Record<string, string> = {
  '@nestjs-template/types': join(root, 'packages/types/src/index.ts'),
  '@FrameForge-api/models': join(root, 'libs/model/src/index.ts'),
};
for (const lib of libs) {
  workspaceAlias[`@FrameForge-api/${lib}`] = join(root, `libs/${lib}/src/index.ts`);
}

const isWorkspaceImport = (id: string) =>
  id.startsWith('@FrameForge-api/') ||
  id.startsWith('@nestjs-template/') ||
  id.startsWith('@oxc-project/runtime');

export default defineConfig({
  entry: [join(here, 'src/main.ts')],
  format: ['cjs'],
  platform: 'node',
  target: 'node22',
  outDir: join(root, 'dist/apps/api'),
  tsconfig: join(here, 'tsconfig.app.json'),
  sourcemap: true,
  clean: true,
  dts: false,
  alias: workspaceAlias,
  deps: {
    neverBundle: (id: string) =>
      !id.startsWith('.') &&
      !id.startsWith('\0') &&
      !isAbsolute(id) &&
      !isWorkspaceImport(id),
  },
});
