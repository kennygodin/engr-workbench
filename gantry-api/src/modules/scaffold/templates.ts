export type ProjectType = 'frontend' | 'backend';

export const PROJECT_TYPES: ProjectType[] = ['frontend', 'backend'];

export type ScaffoldTemplate = {
  type: ProjectType;
  label: string;
  language: string;
  frameworks: string[];
  installCommand: string;
  buildCommand: string;
  testCommand: string;
  /** Path to content. Fixed files, so a new project never depends on a model writing boilerplate. */
  files: Record<string, string>;
};

/** npm package names are lowercase and URL-safe. */
export function packageName(repoName: string) {
  const name = (repoName.split('/').pop() ?? repoName)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '');
  return name || 'app';
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function readme(
  name: string,
  description: string | undefined,
  lines: string[],
) {
  return `# ${name}\n\n${description ? `${description}\n\n` : ''}${lines.join('\n')}\n`;
}

const GITIGNORE = 'node_modules\ndist\ncoverage\n.env\n.DS_Store\n';

function frontend(name: string, description?: string): ScaffoldTemplate {
  return {
    type: 'frontend',
    label: 'Frontend (Vite + React + TypeScript)',
    language: 'TypeScript',
    frameworks: ['React', 'Vite', 'Vitest'],
    installCommand: 'npm install --no-audit --no-fund',
    buildCommand: 'npm run build',
    testCommand: 'npm run test',
    files: {
      '.gitignore': GITIGNORE,
      'README.md': readme(name, description, [
        '## Scripts',
        '',
        '- `npm run dev` starts the dev server',
        '- `npm run build` type-checks and builds',
        '- `npm run test` runs the unit tests',
      ]),
      'package.json': json({
        name: packageName(name),
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'tsc -b && vite build',
          preview: 'vite preview',
          test: 'vitest run',
        },
        dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
        devDependencies: {
          '@types/react': '^19.0.0',
          '@types/react-dom': '^19.0.0',
          '@vitejs/plugin-react': '^5.0.0',
          typescript: '~5.9.0',
          vite: '^7.0.0',
          vitest: '^3.0.0',
        },
      }),
      'tsconfig.json': json({
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          isolatedModules: true,
          types: ['vite/client'],
        },
        include: ['src', 'vite.config.ts'],
      }),
      'vite.config.ts': `import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [react()] });\n`,
      'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${name}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`,
      'src/main.tsx': `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport { App } from './app';\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n`,
      'src/app.tsx': `import { greeting } from './greeting';\n\nexport function App() {\n  return <h1>{greeting('${name.replace(/'/g, '')}')}</h1>;\n}\n`,
      'src/greeting.ts': `export function greeting(name: string) {\n  return \`Welcome to \${name}\`;\n}\n`,
      'src/greeting.test.ts': `import { describe, expect, it } from 'vitest';\nimport { greeting } from './greeting';\n\ndescribe('greeting', () => {\n  it('names the project', () => {\n    expect(greeting('demo')).toBe('Welcome to demo');\n  });\n});\n`,
    },
  };
}

function backend(name: string, description?: string): ScaffoldTemplate {
  return {
    type: 'backend',
    label: 'Backend (NestJS + TypeScript)',
    language: 'TypeScript',
    frameworks: ['NestJS', 'Jest'],
    installCommand: 'npm install --no-audit --no-fund',
    buildCommand: 'npm run build',
    testCommand: 'npm run test',
    files: {
      '.gitignore': GITIGNORE,
      'README.md': readme(name, description, [
        '## Scripts',
        '',
        '- `npm run start:dev` starts the API with reload (port 3000, `GET /health`)',
        '- `npm run build` compiles to `dist`',
        '- `npm run test` runs the unit tests',
      ]),
      'package.json': json({
        name: packageName(name),
        private: true,
        version: '0.1.0',
        scripts: {
          build: 'nest build',
          start: 'nest start',
          'start:dev': 'nest start --watch',
          'start:prod': 'node dist/main',
          test: 'jest',
        },
        dependencies: {
          '@nestjs/common': '^11.0.0',
          '@nestjs/core': '^11.0.0',
          '@nestjs/platform-express': '^11.0.0',
          'reflect-metadata': '^0.2.2',
          rxjs: '^7.8.1',
        },
        devDependencies: {
          '@nestjs/cli': '^11.0.0',
          '@nestjs/testing': '^11.0.0',
          '@types/jest': '^29.5.14',
          '@types/node': '^22.0.0',
          jest: '^29.7.0',
          'ts-jest': '^29.2.5',
          typescript: '~5.7.0',
        },
        jest: {
          moduleFileExtensions: ['js', 'json', 'ts'],
          rootDir: 'src',
          testRegex: '.*\\.spec\\.ts$',
          transform: { '^.+\\.ts$': 'ts-jest' },
          testEnvironment: 'node',
        },
      }),
      'nest-cli.json': json({
        $schema: 'https://json.schemastore.org/nest-cli',
        collection: '@nestjs/schematics',
        sourceRoot: 'src',
      }),
      'tsconfig.json': json({
        compilerOptions: {
          module: 'commonjs',
          target: 'ES2022',
          declaration: true,
          removeComments: true,
          emitDecoratorMetadata: true,
          experimentalDecorators: true,
          allowSyntheticDefaultImports: true,
          sourceMap: true,
          outDir: './dist',
          incremental: true,
          skipLibCheck: true,
          strict: true,
        },
      }),
      'tsconfig.build.json': json({
        extends: './tsconfig.json',
        exclude: ['node_modules', 'dist', 'test', '**/*spec.ts'],
      }),
      'src/main.ts': `import { NestFactory } from '@nestjs/core';\nimport { AppModule } from './app.module';\n\nasync function bootstrap() {\n  const app = await NestFactory.create(AppModule);\n  await app.listen(process.env.PORT ?? 3000);\n}\nvoid bootstrap();\n`,
      'src/app.module.ts': `import { Module } from '@nestjs/common';\nimport { AppController } from './app.controller';\n\n@Module({ controllers: [AppController] })\nexport class AppModule {}\n`,
      'src/app.controller.ts': `import { Controller, Get } from '@nestjs/common';\n\n@Controller()\nexport class AppController {\n  @Get('health')\n  health() {\n    return { status: 'ok' };\n  }\n}\n`,
      'src/app.controller.spec.ts': `import { AppController } from './app.controller';\n\ndescribe('AppController', () => {\n  it('reports ok', () => {\n    expect(new AppController().health()).toEqual({ status: 'ok' });\n  });\n});\n`,
    },
  };
}

export function getTemplate(
  type: ProjectType,
  name: string,
  description?: string,
): ScaffoldTemplate {
  return type === 'frontend'
    ? frontend(name, description)
    : backend(name, description);
}
