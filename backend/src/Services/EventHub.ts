import {ClusterEvents} from '@stefanwerfling/figtree';
import type {ProcessState} from '@stefanwerfling/flowtree';
import type {NodeEvent, ProcessEvent, TaskChange} from 'flowtree-node-schemas';

/**
 * Cluster channels of flowtree-node (ClusterEvents: local without cluster, Pub/Sub on the cluster store).
 */
export class EventHub {

    /**
     * Process / workflow events for the WebSocket clients.
     */
    public static readonly CHANNEL_NODE = 'flowtree:node';

    /**
     * Credentials changed: reload the vault index.
     */
    public static readonly CHANNEL_CREDENTIALS = 'flowtree:credentials';

    /**
     * Emit a process change.
     * @param {ProcessState} state
     * @param {boolean} deleted
     */
    public static process(state: ProcessState, deleted: boolean): void {
        const event: ProcessEvent = {
            type: 'process',
            id: state.id,
            workflow: state.workflow,
            version: state.version,
            status: state.status,
            parentId: state.parentId,
            revision: state.revision
        };

        if (deleted) {
            event.deleted = true;
        }

        ClusterEvents.emitSafe(EventHub.CHANNEL_NODE, event);
    }

    /**
     * Emit a new workflow version.
     * @param {string} id
     * @param {number} version
     */
    public static workflow(id: string, version: number): void {
        const event: NodeEvent = {type: 'workflow', id: id, version: version};

        ClusterEvents.emitSafe(EventHub.CHANNEL_NODE, event);
    }

    /**
     * Emit a task change (no title, no candidates: clients reload what they see).
     * @param {string} id
     * @param {string} process
     * @param {string} workflow
     * @param {TaskChange} change
     */
    public static task(id: string, process: string, workflow: string, change: TaskChange): void {
        const event: NodeEvent = {type: 'task', id: id, process: process, workflow: workflow, change: change};

        ClusterEvents.emitSafe(EventHub.CHANNEL_NODE, event);
    }

    /**
     * New or read messages of a user (the event carries only the user id; only that user gets it).
     * @param {string} user
     */
    public static notification(user: string): void {
        const event: NodeEvent = {type: 'notification', user: user};

        ClusterEvents.emitSafe(EventHub.CHANNEL_NODE, event);
    }

    /**
     * Credentials changed.
     */
    public static credentials(): void {
        ClusterEvents.emitSafe(EventHub.CHANNEL_CREDENTIALS, {});
    }

}