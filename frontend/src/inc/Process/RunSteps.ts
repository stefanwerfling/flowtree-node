import {type ProcessState, type TraceRecord} from '@stefanwerfling/flowtree/schemas';
import type {RunStep} from 'jsngraph/chart';

/**
 * Steps of a process run from its trace (run data) for the jsNGraph RunTimeline and WorkflowReplay: one step per
 * trace record (end `at`, duration `ms`), plus a waiting step from a `wait` record to the next record of the token
 * (or to now while the token still waits). User tasks wait with a person badge, timers with a clock.
 */
export class RunSteps {

    /**
     * Steps of the trace (empty without trace).
     * @param {ProcessState} state
     * @param {Function} name label of an entry
     * @param {number} [now]
     * @returns {RunStep[]}
     */
    public static of(state: ProcessState, name: (entry: string) => string, now: number = Date.now()): RunStep[] {
        const trace = [...state.trace ?? []].sort((a, b): number => a.at - b.at);
        const steps: RunStep[] = [];

        trace.forEach((r: TraceRecord, i: number): void => {
            const status = RunSteps.status(r);
            const message = r.message === undefined ? r.kind : `${r.kind}: ${r.message}`;

            if (status !== null) {
                steps.push({lane: r.token, node: r.entry, label: name(r.entry), start: r.at - r.ms, end: r.at, status: status, message: message});
            }

            if (r.kind !== 'wait') {
                return;
            }

            const next = trace.slice(i + 1).find((n: TraceRecord): boolean => n.token === r.token);
            const token = state.tokens.find((t): boolean => t.id === r.token);
            let end: number | null = null;

            if (next !== undefined) {
                end = next.at - next.ms;
            } else if (token?.wait !== undefined && token.wait !== null) {
                end = now;
            }

            if (end === null || end <= r.at) {
                return;
            }

            const step: RunStep = {lane: r.token, node: r.entry, label: name(r.entry), start: r.at, end: end, status: 'waiting', message: message};

            if (r.type === 'UserTask') {
                step.icon = 'person';
            } else if (next === undefined && token?.wait?.until !== undefined && token.wait.until !== null) {
                step.icon = 'clock';
            }

            steps.push(step);
        });

        return steps;
    }

    /**
     * Bar status of a trace record (null: no bar).
     * @param {TraceRecord} r
     * @returns {string|null}
     */
    public static status(r: TraceRecord): RunStep['status'] | null {
        switch (r.kind) {
            case 'error':
            case 'retry':
                return 'error';

            case 'stop': {
                const message = r.message ?? '';

                if (message.startsWith('breakpoint') || message.startsWith('wait')) {
                    return 'waiting';
                }

                if (message.startsWith('remote')) {
                    return 'running';
                }

                return 'error';
            }

            default:
                return 'success';
        }
    }

}