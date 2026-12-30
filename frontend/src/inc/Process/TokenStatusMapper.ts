import {type ProcessState, StopReason, type Token, TokenStatus} from '@stefanwerfling/flowtree/schemas';
import type {WorkflowNodeStatus} from 'jsngraph/workflow';

/**
 * Status of one entry in the run view.
 */
export type EntryRunStatus = {
    status: WorkflowNodeStatus;
    message: string;
};

/**
 * Maps the tokens (and the trace) of a process to jsNGraph node states:
 * ready / remote -> running, wait / breakpoint -> waiting, error / guard / missing-port / node-missing /
 * aborted -> error; entries in the trace without a token -> success (error when their last record is an error).
 * Several tokens on one entry: error > running > waiting.
 */
export class TokenStatusMapper {

    /**
     * Rank (higher wins).
     */
    public static readonly RANK: Record<WorkflowNodeStatus, number> = {
        idle: 0,
        success: 1,
        waiting: 2,
        running: 3,
        error: 4
    };

    /**
     * Status of a token.
     * @param {Token} token
     * @returns {EntryRunStatus}
     */
    public static ofToken(token: Token): EntryRunStatus {
        if (token.status === TokenStatus.ready) {
            return {status: 'running', message: `token ${token.id}: ready`};
        }

        const stop = token.stop;
        const reason = stop?.reason;
        const detail = stop?.error?.message ?? stop?.message ?? '';
        const text = `token ${token.id}: ${reason ?? 'stopped'}${detail === '' ? '' : ` - ${detail}`}`;

        switch (reason) {
            case StopReason.wait:
                return {status: 'waiting', message: TokenStatusMapper.waitText(token, text)};

            case StopReason.breakpoint:
                return {status: 'waiting', message: text};

            case StopReason.remote:
                return {status: 'running', message: token.remote === null ? text : `${text} (node ${token.remote.node})`};
        }

        return {status: 'error', message: text};
    }

    /**
     * Text of a wait.
     * @param {Token} token
     * @param {string} prefix
     * @returns {string}
     */
    public static waitText(token: Token, prefix: string): string {
        const parts: string[] = [prefix];

        const task = token.wait?.task;

        if (task !== undefined) {
            const who = [...task.assignees.users, ...task.assignees.groups.map((g: string): string => `group ${g}`), ...task.assignees.roles.map((r: string): string => `role ${r}`)];

            parts.push(`user task "${task.title}"${who.length === 0 ? '' : ` for ${who.join(', ')}`}`);

            if (task.due !== null) {
                parts.push(`due ${new Date(task.due).toLocaleString()}`);
            }

            return parts.join(', ');
        }

        if (token.wait?.event !== null && token.wait?.event !== undefined) {
            parts.push(`event "${token.wait.event}"`);
        }

        if (token.wait?.until !== null && token.wait?.until !== undefined) {
            parts.push(`until ${new Date(token.wait.until).toLocaleString()}`);
        }

        return parts.join(', ');
    }

    /**
     * Status per entry id.
     * @param {ProcessState} state
     * @returns {Map<string, EntryRunStatus>}
     */
    public static map(state: ProcessState): Map<string, EntryRunStatus> {
        const result = new Map<string, EntryRunStatus>();

        for (const record of state.trace ?? []) {
            result.set(record.entry, {
                status: record.kind === 'error' ? 'error' : 'success',
                message: `${record.kind}${record.message === undefined ? '' : `: ${record.message}`}`
            });
        }

        const fromTokens = new Map<string, EntryRunStatus>();

        for (const token of state.tokens) {
            const status = TokenStatusMapper.ofToken(token);
            const current = fromTokens.get(token.entry);

            if (current === undefined) {
                fromTokens.set(token.entry, status);
            } else if (TokenStatusMapper.RANK[status.status] > TokenStatusMapper.RANK[current.status]) {
                fromTokens.set(token.entry, {status: status.status, message: `${status.message}\n${current.message}`});
            } else {
                current.message = `${current.message}\n${status.message}`;
            }
        }

        for (const [entry, status] of fromTokens) {
            result.set(entry, status);
        }

        return result;
    }

}