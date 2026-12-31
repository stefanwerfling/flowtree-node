import {type ProcessState, StopReason, type Token, TokenStatus} from '@stefanwerfling/flowtree/schemas';
import type {WorkflowBadgeIcon, WorkflowNodeStatus} from 'jsngraph/workflow';
import {StatusStyle} from '../Utils/StatusStyle';
import {I18n} from '../I18n/I18n';

/**
 * Status of one entry in the run view.
 */
export type EntryRunStatus = {
    status: WorkflowNodeStatus;
    message: string;

    /**
     * Badge glyph: person = waits for a user task, clock = waits for a time, pause = breakpoint.
     */
    icon?: WorkflowBadgeIcon;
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
            return {status: 'running', message: I18n.t('token %s: ready', token.id)};
        }

        const stop = token.stop;
        const reason = stop?.reason;
        const detail = stop?.error?.message ?? stop?.message ?? '';
        const text = `${I18n.t('token %s: %s', token.id, reason === undefined ? I18n.t('stopped') : StatusStyle.reasonLabel(reason))}${detail === '' ? '' : ` - ${detail}`}`;

        switch (reason) {
            case StopReason.wait:
                return {
                    status: 'waiting',
                    message: TokenStatusMapper.waitText(token, text),
                    ...TokenStatusMapper.waitIcon(token)
                };

            case StopReason.breakpoint:
                return {status: 'waiting', message: text, icon: 'pause'};

            case StopReason.remote:
                return {status: 'running', message: token.remote === null ? text : `${text} (${I18n.t('node %s', token.remote.node)})`};
        }

        return {status: 'error', message: text};
    }

    /**
     * Badge icon of a wait: person for a user task, clock for a timer.
     * @param {Token} token
     * @returns {object}
     */
    public static waitIcon(token: Token): {icon?: WorkflowBadgeIcon;} {
        if (token.wait?.task !== undefined) {
            return {icon: 'person'};
        }

        if (token.wait?.until !== undefined && token.wait.until !== null) {
            return {icon: 'clock'};
        }

        return {};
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
            const who = [...task.assignees.users, ...task.assignees.groups.map((g: string): string => I18n.t('group %s', g)), ...task.assignees.roles.map((r: string): string => I18n.t('role %s', r))];

            parts.push(who.length === 0 ? I18n.t('user task "%s"', task.title) : I18n.t('user task "%s" for %s', task.title, who.join(', ')));

            if (task.due !== null) {
                parts.push(I18n.t('due %s', new Date(task.due).toLocaleString(I18n.locale())));
            }

            return parts.join(', ');
        }

        if (token.wait?.event !== null && token.wait?.event !== undefined) {
            parts.push(I18n.t('event "%s"', token.wait.event));
        }

        if (token.wait?.until !== null && token.wait?.until !== undefined) {
            parts.push(I18n.t('until %s', new Date(token.wait.until).toLocaleString(I18n.locale())));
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
                fromTokens.set(token.entry, {...status, message: `${status.message}\n${current.message}`});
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