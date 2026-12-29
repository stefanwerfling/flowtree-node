import {defineConfig} from 'vitest/config';

export default defineConfig({
    // legacy decorators + metadata for the TypeORM entities (tests are outside tsconfig.json)
    oxc: {
        decorator: {legacy: true, emitDecoratorMetadata: true}
    },
    test: {
        include: ['tests/**/*.test.ts'],
        testTimeout: 20000
    }
});
