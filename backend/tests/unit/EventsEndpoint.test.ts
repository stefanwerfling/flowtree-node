import type {WebSocketContext} from '@stefanwerfling/figtree';
import type {SessionData} from 'figtree-schemas';
import type {NodeEvent} from 'flowtree-node-schemas';
import {describe, expect, it} from 'vitest';
import type {WebSocket} from 'ws';
import {EventsEndpoint} from '../../src/Ws/EventsEndpoint.js';

const ctx = (): WebSocketContext<SessionData> => ({ws: {} as WebSocket, path: '/ws/v1/events'} as WebSocketContext<SessionData>);

const processEvent = (id: string, workflow: string, parentId: string | null = null): NodeEvent => ({
    type: 'process',
    id: id,
    workflow: workflow,
    version: 1,
    status: 'running' as never,
    parentId: parentId,
    revision: 1
});

describe('EventsEndpoint', () => {
    it('delivers everything without subscription', () => {
        const endpoint = new EventsEndpoint();

        expect(endpoint.acceptsBroadcast(ctx(), processEvent('p1', 'a'))).toBe(true);
        expect(endpoint.acceptsBroadcast(ctx(), {type: 'workflow', id: 'a', version: 2})).toBe(true);
    });

    it('filters by workflow and by process (incl. its children)', async() => {
        const endpoint = new EventsEndpoint();
        const byWorkflow = ctx();
        const byProcess = ctx();

        await endpoint.onMessage(byWorkflow, {workflow: 'a'});
        await endpoint.onMessage(byProcess, {process: 'p1'});

        expect(endpoint.acceptsBroadcast(byWorkflow, processEvent('p9', 'a'))).toBe(true);
        expect(endpoint.acceptsBroadcast(byWorkflow, processEvent('p9', 'b'))).toBe(false);
        expect(endpoint.acceptsBroadcast(byWorkflow, {type: 'workflow', id: 'b', version: 1})).toBe(false);
        expect(endpoint.acceptsBroadcast(byProcess, processEvent('p1', 'b'))).toBe(true);
        expect(endpoint.acceptsBroadcast(byProcess, processEvent('c1', 'b', 'p1'))).toBe(true);
        expect(endpoint.acceptsBroadcast(byProcess, processEvent('p2', 'b'))).toBe(false);

        await endpoint.onMessage(byProcess, {});
        expect(endpoint.acceptsBroadcast(byProcess, processEvent('p2', 'b'))).toBe(true);
    });
});