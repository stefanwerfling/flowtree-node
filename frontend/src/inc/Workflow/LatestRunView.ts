// New: the latest run on the canvas of the workflow editor (input / output view)
import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';
import type {LatestRun, LatestRunEntry, LatestRunPort} from 'flowtree-node-schemas';
import type {WorkflowBadgeIcon, WorkflowEditor as GraphEditor, WorkflowNodeStatus} from 'jsngraph/workflow';
import {I18n} from '../I18n/I18n';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {StatusStyle} from '../Utils/StatusStyle';

/**
 * Status of a node for a run entry.
 */
export type RunNodeStatus = {
    status: WorkflowNodeStatus;
    message: string;
    icon?: WorkflowBadgeIcon;
};

/**
 * LatestRunView - shows a run on the editor canvas like a test run: every entry reached gets its status (ran, waits,
 * failed), every connection taken the number of tokens sent over it ("3 items"), the rest is dimmed. Double click an
 * entry for its input and output values.
 */
export class LatestRunView {

    /**
     * Node status of a run entry.
     * @param {LatestRunEntry} entry
     * @param {string} type entry type of the node
     * @returns {RunNodeStatus}
     */
    public static nodeStatus(entry: LatestRunEntry, type: string = ''): RunNodeStatus {
        const times = entry.count > 1 ? ` (${I18n.t('%d times', entry.count)})` : '';

        switch (entry.kind) {
            case 'error':
                return {status: 'error', message: entry.message ?? I18n.t('failed')};

            case 'wait':
                return {
                    status: 'waiting',
                    message: `${I18n.t('waits')}${times}`,
                    icon: type === 'UserTask' ? 'person' : 'clock'
                };

            case 'stop':
            case 'cancel':
                return {status: 'waiting', message: `${entry.message ?? I18n.t('stopped')}${times}`, icon: 'pause'};

            default:
                return {status: 'success', message: `${I18n.t('ran')}${times}`};
        }
    }

    /**
     * Tokens sent on a port (case-insensitive: flowtree port names are).
     * @param {LatestRunEntry} entry
     * @param {string} port
     * @returns {number}
     */
    public static portCount(entry: LatestRunEntry, port: string): number {
        const name = port.toLowerCase();

        return entry.ports
        .filter((p: LatestRunPort): boolean => p.port.toLowerCase() === name)
        .reduce((sum: number, p: LatestRunPort): number => sum + p.count, 0);
    }

    /**
     * Show a run on the canvas (clears the status shown before).
     * @param {GraphEditor} editor
     * @param {LatestRun} run
     * @param {(id: string) => string} typeOf entry type of a node
     */
    public static apply(editor: GraphEditor, run: LatestRun, typeOf: (id: string) => string): void {
        editor.clearStatus();

        const nodes: string[] = [];
        const connections: string[] = [];
        const all = editor.getDocument().connections;

        for (const entry of run.entries) {
            if (editor.getNode(entry.entry) === undefined) {
                continue;
            }

            const status = LatestRunView.nodeStatus(entry, typeOf(entry.entry));

            editor.setNodeStatus(entry.entry, status.status, status.icon === undefined ? {message: status.message} : {message: status.message, icon: status.icon});
            nodes.push(entry.entry);

            for (const connection of all.filter((c): boolean => c.from.node === entry.entry)) {
                const count = LatestRunView.portCount(entry, connection.from.port);

                if (count > 0) {
                    editor.setConnectionStatus(connection.id, {items: count, status: 'success'});
                    connections.push(connection.id);
                }
            }
        }

        if (nodes.length > 0) {
            editor.setRunPath(nodes, connections);
        }
    }

    /**
     * Line above the canvas: which run is shown, refresh, open the process, close.
     * @param {LatestRun} run
     * @param {number} shownVersion version in the editor
     * @param {{refresh: () => void; open: (id: string) => void; close: () => void}} actions
     * @returns {JQuery}
     */
    public static bar(run: LatestRun, shownVersion: number, actions: {refresh: () => void; open: (id: string) => void; close: () => void;}): JQuery {
        const bar = jQuery('<div class="alert alert-secondary py-1 px-2 small d-flex flex-wrap align-items-center gap-2 mb-2 ft-run-bar"/>');
        const running = run.status === ProcessStatus.running || run.status === ProcessStatus.new;

        bar.append(
            Html.icon(running ? 'fa-spinner fa-spin' : 'fa-clock-rotate-left'),
            jQuery('<span class="fw-semibold"/>').text(I18n.t('Latest run')),
            Html.link(run.process.slice(0, 8), (): void => {
                actions.open(run.process);
            }).addClass('font-monospace').attr('title', I18n.t('Open the process')),
            jQuery('<span/>').append(document.createTextNode(`${StatusStyle.processLabel(run.status)} · `), Format.dateTimeShort(run.at) ?? '-')
        );

        if (run.version !== shownVersion) {
            bar.append(jQuery('<span class="badge text-bg-warning"/>').text(I18n.t('ran on version %d', run.version)));
        }

        bar.append(jQuery('<span class="text-body-secondary"/>').text(run.values ?
            I18n.t('Double click an entry for its input and output.') :
            I18n.t('Values were not recorded: set the run data in the settings to "Steps with input and output data".')));

        const tools = jQuery('<span class="ms-auto d-flex gap-1"/>').appendTo(bar);

        jQuery('<button type="button" class="btn btn-sm btn-link p-0 px-1"/>')
        .attr('title', I18n.t('Refresh'))
        .append(Html.icon('fa-rotate'))
        .on('click', actions.refresh)
        .appendTo(tools);

        jQuery('<button type="button" class="btn-close btn-sm"/>')
        .attr('title', I18n.t('Close'))
        .attr('aria-label', I18n.t('Close'))
        .on('click', actions.close)
        .appendTo(tools);

        return bar;
    }

}