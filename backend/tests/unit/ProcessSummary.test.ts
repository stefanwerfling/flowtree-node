// New: summary columns of the process list (U6)
import {
    type EntryHandler,
    EntryHandlerRegistry,
    MemoryExecutionQueue,
    MemoryProcessStore,
    ProcessEngine,
    Ports,
    registerBasicHandlers,
    type StepResult,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {describe, expect, it} from 'vitest';
import {MariaDbProcessStore} from '../../src/Engine/MariaDbProcessStore.js';

const boom: EntryHandler = {
    type: 'Boom',
    version: 1,
    outputs: () => [{name: Ports.ACTION}],
    run: async(): Promise<StepResult> => {
        throw new Error('broken');
    }
};

const definition = (trace: boolean, fail: boolean): WorkflowDefinition => ({
    format: 2,
    id: 'sum',
    version: 1,
    name: 'Summary',
    ...trace ? {settings: {trace: 'params' as never}} : {},
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, name: 'Start', config: {}},
        fail ?
            {id: 'x', type: 'Boom', typeVersion: 1, name: 'Boom', config: {}} :
            {id: 'x', type: 'Wait', typeVersion: 1, name: 'Wait', config: {seconds: 3600}},
        {id: 'e', type: 'End', typeVersion: 1, name: 'End', config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'x'}},
        {from: {entry: 'x', port: 'action'}, to: {entry: 'e'}}
    ]
});

const run = async(trace: boolean, fail: boolean): Promise<ReturnType<typeof MariaDbProcessStore.summary>> => {
    const queue = new MemoryExecutionQueue();
    const engine = new ProcessEngine({
        store: new MemoryProcessStore(),
        queue: queue,
        runtime: {handlers: registerBasicHandlers(new EntryHandlerRegistry()).register(boom)}
    });

    await engine.deploy(definition(trace, fail));

    const consumer = await engine.listen();
    const state = await engine.start('sum');

    await queue.idle();
    await consumer.stop();

    return MariaDbProcessStore.summary(await engine.get(state.id) ?? state);
};

describe('MariaDbProcessStore.summary', () => {
    it('counts the entries reached with run data', async() => {
        const summary = await run(true, false);

        expect(summary.reached).toBe(2);
        expect(summary.began).not.toBeNull();
        expect(summary.ended).toBeNull();
        expect(summary.error).toBeNull();
    });

    it('leaves the progress unknown without run data', async() => {
        expect((await run(false, false)).reached).toBeNull();
    });

    it('keeps the first error message', async() => {
        const summary = await run(true, true);

        expect(summary.error).toContain('broken');
    });
});