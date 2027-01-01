// New: built-in node entry SharedCounter
import {
    EntryHandlerRegistry,
    MemoryExecutionQueue,
    MemoryProcessStore,
    ProcessEngine,
    registerBasicHandlers,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {describe, expect, it} from 'vitest';
import type {SharedCounters} from '../../src/Engine/CounterStore.js';
import {registerNodeHandlers} from '../../src/Entries/NodeHandlers.js';

/**
 * Counters in memory, like the table counter.
 * @returns {SharedCounters & {values: Map<string, number>}}
 */
const memory = (): SharedCounters & {values: Map<string, number>;} => {
    const values = new Map<string, number>();

    return {
        values: values,
        count: async(tenant: string, name: string, step: number, start: number, reset: boolean): Promise<number> => {
            const key = `${tenant}/${name}`;
            const value = reset ? start : (values.get(key) ?? start) + step;

            values.set(key, value);

            return value;
        }
    };
};

const definition = (tenant: string | undefined): WorkflowDefinition => ({
    format: 2,
    id: `inv${tenant ?? ''}`,
    version: 1,
    name: 'Invoice',
    ...tenant === undefined ? {} : {tenant: tenant},
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, name: 'Start', config: {}},
        {id: 'c', type: 'SharedCounter', typeVersion: 1, name: 'Number', config: {name: 'invoice', start: 1000, target: 'invoice.nr'}},
        {id: 'e', type: 'End', typeVersion: 1, name: 'End', config: {}}
    ],
    edges: [{from: {entry: 's', port: 'action'}, to: {entry: 'c'}}, {from: {entry: 'c', port: 'action'}, to: {entry: 'e'}}]
});

describe('SharedCounter', () => {
    it('counts across processes, per tenant', async() => {
        const counters = memory();
        const queue = new MemoryExecutionQueue();
        const engine = new ProcessEngine({store: new MemoryProcessStore(), queue: queue, runtime: {handlers: registerNodeHandlers(registerBasicHandlers(new EntryHandlerRegistry()), counters)}});

        await engine.deploy(definition(undefined));
        await engine.deploy(definition('acme'));
        await engine.listen();

        const ids = [
            (await engine.start('inv')).id,
            (await engine.start('inv')).id,
            (await engine.start('invacme', {tenant: 'acme'})).id
        ];

        await queue.idle();

        const numbers = await Promise.all(ids.map(async(id: string): Promise<unknown> => (await engine.get(id))?.result));

        expect(numbers).toEqual([{invoice: {nr: 1001}}, {invoice: {nr: 1002}}, {invoice: {nr: 1001}}]);
        expect(counters.values.get('/invoice')).toBe(1002);
    });
});