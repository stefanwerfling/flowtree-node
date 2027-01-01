// New: steps per entry of the latest run (input / output view of the editor)
import {
    EntryHandlerRegistry,
    MemoryExecutionQueue,
    MemoryProcessStore,
    ProcessEngine,
    registerBasicHandlers,
    type ProcessState,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import type {LatestRunEntry} from 'flowtree-node-schemas';
import {describe, expect, it} from 'vitest';
import {WorkflowService} from '../../src/Services/WorkflowService.js';

const definition: WorkflowDefinition = {
    format: 2,
    id: 'io',
    version: 1,
    name: 'Input / output',
    settings: {trace: 'params' as never},
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, name: 'Start', config: {}},
        {id: 'split', type: 'Split', typeVersion: 1, name: 'Each', config: {field: 'items', as: 'item'}},
        {id: 'sw', type: 'Switch', typeVersion: 1, name: 'Route', config: {field: 'item', cases: [{port: 'big', op: 'gt', value: 10}]}},
        {id: 'mark', type: 'Set', typeVersion: 1, name: 'Mark', config: {values: {big: true}}},
        {id: 'e', type: 'End', typeVersion: 1, name: 'End', config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'split'}},
        {from: {entry: 'split', port: 'item'}, to: {entry: 'sw'}},
        {from: {entry: 'split', port: 'empty'}, to: {entry: 'e'}},
        {from: {entry: 'sw', port: 'big'}, to: {entry: 'mark'}},
        {from: {entry: 'sw', port: 'default'}, to: {entry: 'e'}},
        {from: {entry: 'mark', port: 'action'}, to: {entry: 'e'}}
    ]
};

const run = async(): Promise<ProcessState> => {
    const queue = new MemoryExecutionQueue();
    const engine = new ProcessEngine({
        store: new MemoryProcessStore(),
        queue: queue,
        runtime: {handlers: registerBasicHandlers(new EntryHandlerRegistry())}
    });

    await engine.deploy(definition);

    const consumer = await engine.listen();
    const state = await engine.start('io', {params: {items: [5, 20, 30]}});

    await queue.idle();
    await consumer.stop();

    return await engine.get(state.id) ?? state;
};

describe('WorkflowService.runEntries', () => {
    it('counts the steps and ports per entry', async() => {
        const state = await run();
        const summary = WorkflowService.runEntries(state.trace ?? []);
        const of = (id: string): LatestRunEntry | undefined => summary.entries.find((e): boolean => e.entry === id);

        expect(summary.values).toBe(true);
        expect(of('sw')?.count).toBe(3);
        expect(of('sw')?.ports).toEqual(expect.arrayContaining([{port: 'big', count: 2}, {port: 'default', count: 1}]));
        expect(of('mark')?.count).toBe(2);
        // one token per element of the list
        expect(of('split')?.ports).toEqual([{port: 'item', count: 3}]);
    });

    it('keeps input and output of a step', async() => {
        const state = await run();
        const record = [...state.trace ?? []].reverse().find((r): boolean => r.entry === 'mark');

        expect(record?.params).toMatchObject({item: 30});
        expect(record?.output).toMatchObject({item: 30, big: true});
    });

    it('is empty without a trace', () => {
        expect(WorkflowService.runEntries([])).toEqual({entries: [], values: false});
    });
});