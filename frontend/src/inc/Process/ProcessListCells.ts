import {Badge2} from 'bambooo';
import {ProcessStatus, StopReason} from '@stefanwerfling/flowtree/schemas';
import type {ProcessListItem, ProcessListPosition, ProcessListTask} from 'flowtree-node-schemas';
import {I18n} from '../I18n/I18n';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {StatusStyle} from '../Utils/StatusStyle';

/**
 * ProcessListCells - cells of the process list (U6 of flowtree docs/ui-roadmap.md): several lines per cell like the
 * lists of the PHP original - what and where in one cell, status with progress, who is responsible, times.
 */
export class ProcessListCells {

    /**
     * The process has finished (ended, failed or aborted).
     * @param {ProcessListItem} item
     * @returns {boolean}
     */
    public static isDone(item: ProcessListItem): boolean {
        return item.status === ProcessStatus.ended || item.status === ProcessStatus.failed || item.status === ProcessStatus.aborted;
    }

    /**
     * Sentence of one position: "Waits at X", "Failed at X", "Runs at X".
     * @param {ProcessListPosition} position
     * @returns {string}
     */
    public static positionText(position: ProcessListPosition): string {
        switch (position.reason) {
            case null:
                return I18n.t('Runs at %s', position.name);

            case StopReason.wait:
                return I18n.t('Waits at %s', position.name);

            case StopReason.error:
                return I18n.t('Failed at %s', position.name);

            default:
                return `${I18n.t('Stopped at %s', position.name)} (${StatusStyle.reasonLabel(position.reason)})`;
        }
    }

    /**
     * Process cell: workflow, where it is, the error, short id.
     * @param {ProcessListItem} item
     * @param {() => void} open
     * @returns {JQuery}
     */
    public static process(item: ProcessListItem, open: () => void): JQuery {
        const cell = jQuery('<div class="ft-cell"/>');

        jQuery('<div/>').append(
            Html.link(item.name, open).addClass('fw-semibold'),
            ' ',
            Html.muted(`v${item.version}`)
        ).appendTo(cell);

        const positions = item.positions.slice(0, 3);

        for (const position of positions) {
            const line = jQuery('<div class="small"/>').text(ProcessListCells.positionText(position)).attr('title', position.entry);

            if (position.reason === StopReason.error) {
                line.addClass('text-danger');
            }

            cell.append(line);
        }

        if (item.positions.length > positions.length) {
            cell.append(jQuery('<div class="small text-body-secondary"/>').text(I18n.t('%d more branches', item.positions.length - positions.length)));
        }

        if (item.error !== null) {
            cell.append(jQuery('<div class="small text-danger text-truncate ft-cell-error"/>').text(item.error).attr('title', item.error));
        }

        const meta = jQuery('<div class="small text-body-secondary"/>').appendTo(cell);

        meta.append(jQuery('<span class="font-monospace"/>').text(item.id.slice(0, 8)).attr('title', item.id));

        if (item.tenant !== null) {
            meta.append(document.createTextNode(` · ${item.tenant}`));
        }

        return cell;
    }

    /**
     * Status cell: badge and progress (entries reached; done = full).
     * @param {ProcessListItem} item
     * @returns {JQuery}
     */
    public static status(item: ProcessListItem): JQuery {
        const cell = jQuery('<div class="ft-cell ft-cell-status"/>');

        cell.append(new Badge2({text: StatusStyle.processLabel(item.status), type: StatusStyle.process(item.status)}).getElement());

        let percent: number | null = null;
        let text = '';

        if (item.status === ProcessStatus.ended) {
            percent = 100;
        } else if (item.reached !== null && item.total !== null && item.total > 0) {
            percent = Math.round(Math.min(item.reached, item.total) / item.total * 100);
            text = `${Math.min(item.reached, item.total)} / ${item.total}`;
        }

        if (percent !== null) {
            // the badge class "text-bg-x" as bar color "bg-x"
            const tone = String(StatusStyle.process(item.status)).replace('text-bg-', 'bg-');
            const bar = jQuery('<div class="progress-bar"/>').css('width', `${percent}%`).addClass(tone);

            if (!ProcessListCells.isDone(item)) {
                bar.addClass('progress-bar-striped');
            }

            jQuery('<div class="progress mt-1" role="progressbar" style="height:0.35rem"/>')
            .attr('aria-valuenow', percent).attr('aria-valuemin', 0).attr('aria-valuemax', 100)
            .attr('title', text === '' ? I18n.t('done') : I18n.t('%d of %d entries reached', Math.min(item.reached ?? 0, item.total ?? 0), item.total ?? 0))
            .append(bar)
            .appendTo(cell);
        }

        if (text !== '') {
            cell.append(jQuery('<div class="small text-body-secondary"/>').text(text));
        }

        return cell;
    }

    /**
     * Responsible cell: who works on the open tasks (the user who took it, else the candidates).
     * @param {ProcessListItem} item
     * @returns {JQuery|null}
     */
    public static responsible(item: ProcessListItem): JQuery | null {
        if (item.tasks.length === 0) {
            return null;
        }

        const cell = jQuery('<div class="ft-cell"/>');
        const line = (icon: string, text: string, title: string): void => {
            cell.append(jQuery('<div class="small text-truncate"/>').attr('title', title).append(Html.icon(icon), ' ', document.createTextNode(text)));
        };

        for (const task of item.tasks.slice(0, 2)) {
            const names = ProcessListCells._candidates(task);

            if (task.claimedByName !== null) {
                line('fa-user-check', task.claimedByName, task.title);
            } else if (names === '') {
                line('fa-users', I18n.t('every user'), task.title);
            } else {
                line('fa-users', names, task.title);
            }
        }

        if (item.tasks.length > 2) {
            cell.append(jQuery('<div class="small text-body-secondary"/>').text(I18n.t('%d more tasks', item.tasks.length - 2)));
        }

        return cell;
    }

    /**
     * Time cell: start and duration (time since the start while it runs), due time.
     * @param {ProcessListItem} item
     * @param {number} now
     * @returns {JQuery}
     */
    public static time(item: ProcessListItem, now: number = Date.now()): JQuery {
        const cell = jQuery('<div class="ft-cell"/>');
        const began = item.began ?? item.created;

        cell.append(jQuery('<div/>').append(Format.dateTimeShort(began) ?? '-'));

        let duration: string;

        if (ProcessListCells.isDone(item)) {
            duration = item.ended === null ? Format.ms(item.runTime) : Format.ms(Math.max(0, item.ended - began));
        } else {
            duration = I18n.t('for %s', Format.ms(Math.max(0, now - began)));
        }

        cell.append(jQuery('<div class="small text-body-secondary"/>').text(duration));

        if (item.wakeAt !== null && !ProcessListCells.isDone(item)) {
            cell.append(jQuery('<div class="small"/>').append(Html.icon('fa-clock'), ' ', Format.dateTimeShort(item.wakeAt) ?? '-'));
        }

        return cell;
    }

    /**
     * Candidates as text: users, @groups, roles.
     * @param {ProcessListTask} task
     * @returns {string}
     * @protected
     */
    protected static _candidates(task: ProcessListTask): string {
        return [
            ...task.users,
            ...task.groups.map((g: string): string => `@${g}`),
            ...task.roles.map((r: string): string => I18n.t('role %s', r))
        ].join(', ');
    }

}