// New: built-in node entry Notify
import {
    EntryHandlerRegistry,
    MemoryExecutionQueue,
    MemoryProcessStore,
    ProcessEngine,
    registerBasicHandlers,
    WorkflowCompiler,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {NotifyLevel} from 'flowtree-node-schemas';
import {describe, expect, it} from 'vitest';
import type {SharedCounters} from '../../src/Engine/CounterStore.js';
import {registerNodeHandlers} from '../../src/Entries/NodeHandlers.js';
import type {Notifier, NotifyMessage, NotifyRecipients} from '../../src/Services/NotificationService.js';

const counters: SharedCounters = {count: async(): Promise<number> => 1};

const definition = (config: Record<string, unknown>): WorkflowDefinition => ({
    format: 2,
    id: 'order',
    version: 1,
    name: 'Order',
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, name: 'Start', config: {}},
        {id: 'n', type: 'Notify', typeVersion: 1, name: 'Tell', config: config},
        {id: 'e', type: 'End', typeVersion: 1, name: 'End', config: {}}
    ],
    edges: [{from: {entry: 's', port: 'action'}, to: {entry: 'n'}}, {from: {entry: 'n', port: 'action'}, to: {entry: 'e'}}]
});

describe('Notify', () => {
    it('renders the message, collects the users and goes on', async() => {
        const sent: {message: NotifyMessage; to: NotifyRecipients;}[] = [];
        const notifier: Notifier = {
            notify: async(message: NotifyMessage, to: NotifyRecipients): Promise<number> => {
                sent.push({message: message, to: to});

                return 1;
            }
        };
        const queue = new MemoryExecutionQueue();
        const engine = new ProcessEngine({store: new MemoryProcessStore(), queue: queue, runtime: {handlers: registerNodeHandlers(registerBasicHandlers(new EntryHandlerRegistry()), counters, notifier)}});

        await engine.deploy(definition({
            title: 'Order {{params.order}} waits',
            text: 'Total {{params.total}}',
            level: 'warning',
            users: ['anna'],
            groups: ['sales'],
            expression: '{{params.manager}}, anna'
        }));
        await engine.listen();

        const id = (await engine.start('order', {params: {order: 4711, total: 99, manager: 'bob'}})).id;

        await queue.idle();

        expect((await engine.get(id))?.status).toBe('ended');
        expect(sent).toEqual([{
            message: {title: 'Order 4711 waits', text: 'Total 99', level: NotifyLevel.warning, process: id, workflow: 'order'},
            to: {users: ['anna', 'bob'], groups: ['sales'], roles: []}
        }]);
    });

    it('needs a title and recipients', () => {
        const registry = registerNodeHandlers(registerBasicHandlers(new EntryHandlerRegistry()), counters, {notify: async(): Promise<number> => 0});
        const result = WorkflowCompiler.compile(definition({title: ''}), registry);

        expect(result.ok).toBe(false);
        expect(JSON.stringify(result.ok ? [] : result.errors)).toMatch(/title: enter a title; name users/u);
    });
});