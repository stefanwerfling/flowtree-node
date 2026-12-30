import type {WebSocketContext} from '@stefanwerfling/figtree';
import type {SessionData} from 'figtree-schemas';
import type {NodeEvent} from 'flowtree-node-schemas';
import {describe, expect, it} from 'vitest';
import type {WebSocket} from 'ws';
import {EventsEndpoint} from '../../src/Ws/EventsEndpoint.js';

const ctx = (role: string = 'admin'): WebSocketContext<SessionData> => ({
    ws: {} as WebSocket,
    path: '/ws/v1/events',
    session: {user: {isLogin: true, userid: 'u1', role: role}}
} as unknown as WebSocketContext<SessionData>);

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

    it('sends task events to every role, process and workflow events only with process_read', async() => {
        const endpoint = new EventsEndpoint();
        const user = ctx('user');
        const viewer = ctx('viewer');
        const task: NodeEvent = {type: 'task', id: 't1', process: 'p1', workflow: 'a', change: 'created' as never};

        expect(endpoint.acceptsBroadcast(user, task)).toBe(true);
        expect(endpoint.acceptsBroadcast(user, processEvent('p1', 'a'))).toBe(false);
        expect(endpoint.acceptsBroadcast(user, {type: 'workflow', id: 'a', version: 2})).toBe(false);
        expect(endpoint.acceptsBroadcast(viewer, processEvent('p1', 'a'))).toBe(true);
        expect(endpoint.acceptsBroadcast({...ctx(), session: undefined} as WebSocketContext<SessionData>, task)).toBe(false);

        await endpoint.onMessage(viewer, {process: 'p2'});
        expect(endpoint.acceptsBroadcast(viewer, task)).toBe(false);
    });
});