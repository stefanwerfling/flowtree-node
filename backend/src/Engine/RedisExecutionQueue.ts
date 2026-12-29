import type {ClusterQueue, ClusterQueueMessage} from '@stefanwerfling/figtree';
import type {Consumer, EnqueueOptions, ExecutionJob, ExecutionQueue} from '@stefanwerfling/flowtree';

/**
 * flowtree ExecutionQueue on a figtree ClusterQueue (RedisClusterQueue in production): at-least-once delivery is
 * fine, the ProcessEngine runs every job under a process lease.
 */
export class RedisExecutionQueue implements ExecutionQueue {

    protected _queue: ClusterQueue;

    /**
     * Constructor.
     * @param {ClusterQueue} queue
     */
    public constructor(queue: ClusterQueue) {
        this._queue = queue;
    }

    /**
     * The underlying queue (stats, dead letters).
     * @returns {ClusterQueue}
     */
    public getQueue(): ClusterQueue {
        return this._queue;
    }

    public async enqueue(job: ExecutionJob, options: EnqueueOptions = {}): Promise<void> {
        await this._queue.enqueue(job, options);
    }

    public async consume(handler: (job: ExecutionJob) => Promise<void>, options: {concurrency?: number;} = {}): Promise<Consumer> {
        return this._queue.consume<ExecutionJob>(async(message: ClusterQueueMessage<ExecutionJob>): Promise<void> => handler(message.payload), options);
    }

}