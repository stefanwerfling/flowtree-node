import {ProcessStatus, type ProcessState, StopReason, type Token, TokenStatus, type WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../I18n/I18n';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {StatusStyle} from '../Utils/StatusStyle';
import {TokenStatusMapper} from './TokenStatusMapper';

/**
 * Links of the overview to the rest of the page.
 */
export type ProcessOverviewLinks = {

    /**
     * Name of an entry id.
     */
    entryName: (id: string) => string;

    /**
     * Show an entry in the flow tab.
     */
    showEntry: (id: string) => void;

    /**
     * Link to the workflow, a process.
     */
    workflow: () => JQuery;
    process: (id: string) => JQuery;
};

/**
 * Progress of a process.
 */
export type ProcessProgress = {

    /**
     * Entries reached (trace and token positions).
     */
    reached: number;
    total: number;

    /**
     * Run data recorded: without it only the current positions are known.
     */
    known: boolean;
};

/**
 * ProcessOverview - the first tab of the process view (U5 of flowtree docs/ui-roadmap.md): what the process is doing
 * in one sentence per branch (where it waits and for whom, what failed), progress, times and links. Details stay in the
 * other tabs.
 */
export class ProcessOverview {

    /**
     * Progress by entries reached.
     * @param {ProcessState} state
     * @param {WorkflowDefinition|null} definition
     * @returns {ProcessProgress}
     */
    public static progress(state: ProcessState, definition: WorkflowDefinition | null): ProcessProgress {
        const total = definition?.entries.length ?? 0;
        const reached = new Set<string>();

        for (const record of state.trace ?? []) {
            reached.add(record.entry);
        }

        for (const token of state.tokens) {
            reached.add(token.entry);
        }

        if (definition !== null) {
            const ids = new Set(definition.entries.map((e): string => e.id));

            for (const id of [...reached]) {
                if (!ids.has(id)) {
                    reached.delete(id);
                }
            }
        }

        return {reached: Math.min(reached.size, total), total: total, known: (state.trace?.length ?? 0) > 0};
    }

    /**
     * Duration for people: run time of an ended process, else the time since the start (the run time counts work
     * only, a waiting process would show 0).
     * @param {ProcessState} state
     * @returns {string}
     */
    public static duration(state: ProcessState): string {
        const done = state.status === ProcessStatus.ended || state.status === ProcessStatus.failed || state.status === ProcessStatus.aborted;

        if (done || state.stats.began === null) {
            return `${I18n.t('Run time')} ${Format.ms(state.stats.runTime)}`;
        }

        return I18n.t('Running for %s', Format.ms(Math.max(0, Date.now() - state.stats.began)));
    }

    /**
     * Sentence of one token: where it is and why.
     * @param {Token} token
     * @param {(id: string) => string} entryName
     * @returns {string}
     */
    public static tokenText(token: Token, entryName: (id: string) => string): string {
        const at = entryName(token.entry);

        if (token.status === TokenStatus.ready) {
            return I18n.t('Runs at %s.', at);
        }

        const stop = token.stop;
        const detail = stop?.error?.message ?? stop?.message ?? '';

        switch (stop?.reason) {
            case StopReason.wait:
                return TokenStatusMapper.waitText(token, I18n.t('Waits at %s', at));

            case StopReason.breakpoint:
                return I18n.t('Paused at the breakpoint of %s.', at);

            case StopReason.remote:
                return token.remote === null ? I18n.t('Runs at %s on another node.', at) : I18n.t('Runs at %s on node %s.', at, token.remote.node);

            case StopReason.error:
                return detail === '' ? I18n.t('Failed at %s.', at) : I18n.t('Failed at %s: %s', at, detail);

            default:
                return `${I18n.t('Stopped at %s', at)}: ${stop === null ? I18n.t('stopped') : StatusStyle.reasonLabel(stop.reason)}${detail === '' ? '' : ` - ${detail}`}`;
        }
    }

    /**
     * Render the overview.
     * @param {JQuery} body
     * @param {ProcessState} state
     * @param {WorkflowDefinition|null} definition
     * @param {ProcessOverviewLinks} links
     */
    public static render(body: JQuery, state: ProcessState, definition: WorkflowDefinition | null, links: ProcessOverviewLinks): void {
        body.empty();

        // what happens ------------------------------------------------------------------------------------------------
        const ended = state.status === ProcessStatus.ended;
        const failed = state.status === ProcessStatus.failed || state.status === ProcessStatus.aborted;
        let tone = 'primary';
        let icon = 'fa-gears';

        if (ended) {
            tone = 'success';
            icon = 'fa-circle-check';
        } else if (failed) {
            tone = 'danger';
            icon = 'fa-circle-exclamation';
        } else if (state.status === ProcessStatus.waiting) {
            tone = 'warning';
            icon = 'fa-hourglass-half';
        }

        const callout = jQuery('<div class="alert d-flex gap-3 align-items-start"/>').addClass(`alert-${tone}`).appendTo(body);

        callout.append(jQuery('<i class="fa-solid fa-2x mt-1" aria-hidden="true"/>').addClass(icon));

        const text = jQuery('<div class="flex-grow-1"/>').appendTo(callout);

        jQuery('<div class="fs-5 fw-semibold mb-1"/>').text(StatusStyle.processLabel(state.status)).appendTo(text);

        if (ended) {
            text.append(jQuery('<div/>').text(state.stats.ended === null ?
                I18n.t('The process has ended.') :
                I18n.t('Ended %s after %s.', Format.dateTime(state.stats.ended), Format.ms(state.stats.runTime))));
        }

        const tokens = [...state.tokens].sort((a: Token, b: Token): number => Number(a.stop?.reason !== StopReason.error) - Number(b.stop?.reason !== StopReason.error));
        const lines = jQuery('<ul class="list-unstyled mb-0"/>').appendTo(text);

        for (const token of tokens.slice(0, 10)) {
            const li = jQuery('<li class="mb-1"/>').appendTo(lines);

            li.append(document.createTextNode(ProcessOverview.tokenText(token, links.entryName)), ' ');
            li.append(Html.link(I18n.t('show'), (): void => {
                links.showEntry(token.entry);
            }));
        }

        if (tokens.length > 10) {
            lines.append(jQuery('<li class="small"/>').text(I18n.t('%d more branches: see Technical.', tokens.length - 10)));
        }

        if (!ended && tokens.length === 0) {
            lines.append(jQuery('<li/>').text(I18n.t('No branch is active.')));
        }

        // progress -----------------------------------------------------------------------------------------------
        const progress = ProcessOverview.progress(state, definition);

        if (progress.total > 0 && (progress.known || ended)) {
            const percent = ended ? 100 : Math.round(progress.reached / progress.total * 100);
            const box = jQuery('<div class="mb-3"/>').appendTo(body);

            jQuery('<div class="d-flex justify-content-between small mb-1"/>').append(
                jQuery('<span class="fw-semibold"/>').text(I18n.t('Progress')),
                jQuery('<span class="text-body-secondary"/>').text(ended ?
                    I18n.t('done') :
                    I18n.t('%d of %d entries reached', progress.reached, progress.total))
            ).appendTo(box);

            const bar = jQuery('<div class="progress-bar"/>').css('width', `${percent}%`).addClass(`bg-${tone}`);

            if (!ended && !failed) {
                bar.addClass('progress-bar-striped progress-bar-animated');
            }

            jQuery('<div class="progress" role="progressbar" style="height:0.6rem"/>')
            .attr('aria-valuenow', percent).attr('aria-valuemin', 0).attr('aria-valuemax', 100)
            .append(bar)
            .appendTo(box);
        }

        // facts ----------------------------------------------------------------------------------------------------
        const dl = jQuery('<dl class="row mb-0"/>').appendTo(body);
        const fact = (label: string, value: JQuery | string | null): void => {
            if (value === null || value === '') {
                return;
            }

            jQuery('<dt class="col-sm-4 fw-normal text-body-secondary"/>').text(label).appendTo(dl);
            jQuery('<dd class="col-sm-8"/>').append(typeof value === 'string' ? document.createTextNode(value) : value).appendTo(dl);
        };

        fact(I18n.t('Workflow'), links.workflow());
        fact(I18n.t('Started'), state.stats.began === null ? null : `${Format.dateTime(state.stats.began)}${state.triggerSource === null ? '' : ` · ${state.triggerSource}`}`);
        fact(I18n.t('Duration'), ProcessOverview.duration(state));
        fact(I18n.t('Next due'), state.wakeAt === null ? null : Format.dateTime(state.wakeAt));
        fact(I18n.t('Started by process'), state.parentId === null ? null : links.process(state.parentId));
    }

}