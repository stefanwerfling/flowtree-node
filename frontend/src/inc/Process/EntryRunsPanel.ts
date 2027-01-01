import {Card2, CardBodyType2} from 'bambooo';
import {type ProcessState, type TraceRecord, TraceMode, type WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {I18n} from '../I18n/I18n';

/**
 * Run data of one entry (trace records of the process): the runs of the entry clicked in the graph, newest first,
 * and input / output params of the selected run. Keeps entry and run across live reloads.
 */
export class EntryRunsPanel {

    /**
     * Max. runs listed.
     */
    public static readonly MAX_RUNS = 50;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2;

    /**
     * Selected entry id.
     * @protected
     */
    protected _entry: string | null = null;

    /**
     * Selected run (at + token).
     * @protected
     */
    protected _run: string | null = null;

    /**
     * Last state and definition.
     * @protected
     */
    protected _state: ProcessState | null = null;

    /**
     * Definition of the process version.
     * @protected
     */
    protected _definition: WorkflowDefinition | null = null;

    /**
     * Constructor.
     * @param {JQuery} column
     */
    public constructor(column: JQuery) {
        this._card = new Card2({title: I18n.t('Run data'), bodyType: CardBodyType2.none});
        this._card.appendTo(column);
    }

    /**
     * Key of a run.
     * @param {TraceRecord} record
     * @returns {string}
     */
    public static key(record: TraceRecord): string {
        return `${record.at}|${record.token}|${record.kind}`;
    }

    /**
     * Short token id: the counter after the last "." (runtime ids), else the first 8 chars.
     * @param {string} token
     * @returns {string}
     */
    public static shortToken(token: string): string {
        const dot = token.lastIndexOf('.');

        return dot > 0 ? `#${token.slice(dot + 1)}` : token.slice(0, 8);
    }

    /**
     * Top level keys added (+), changed (~) and removed (-) between input and output.
     * @param {Record<string, unknown>} input
     * @param {Record<string, unknown>} output
     * @returns {{key: string; change: string;}[]}
     */
    public static diff(input: Record<string, unknown>, output: Record<string, unknown>): {key: string; change: '+' | '~' | '-';}[] {
        const changes: {key: string; change: '+' | '~' | '-';}[] = [];

        for (const key of Object.keys(output)) {
            if (!(key in input)) {
                changes.push({key: key, change: '+'});
            } else if (JSON.stringify(input[key]) !== JSON.stringify(output[key])) {
                changes.push({key: key, change: '~'});
            }
        }

        for (const key of Object.keys(input)) {
            if (!(key in output)) {
                changes.push({key: key, change: '-'});
            }
        }

        return changes;
    }

    /**
     * Select an entry (graph click).
     * @param {string} entry
     */
    public select(entry: string): void {
        if (this._entry !== entry) {
            this._entry = entry;
            this._run = null;
        }

        this._render();
    }

    /**
     * New state (reload).
     * @param {ProcessState} state
     * @param {WorkflowDefinition|null} definition
     */
    public update(state: ProcessState, definition: WorkflowDefinition | null): void {
        this._state = state;
        this._definition = definition;
        this._render();
    }

    /**
     * Render.
     * @protected
     */
    protected _render(): void {
        const body = this._card.getBodyElement().empty();
        const state = this._state;

        if (state === null) {
            return;
        }

        const mode = this._definition?.settings?.trace ?? TraceMode.off;
        const trace = state.trace ?? [];

        if (trace.length === 0) {
            body.append(Html.text(mode === TraceMode.off ?
                I18n.t('Run data is off for this workflow version. Switch it on in the workflow settings ("Run data"); new runs record it.') :
                I18n.t('No run data recorded yet.'), 'div', 'text-muted'));
            return;
        }

        if (this._entry === null) {
            body.append(Html.text(I18n.t('Click an entry in the graph to see its runs (%d records).', trace.length), 'div', 'text-muted'));
            return;
        }

        const entry = this._definition?.entries.find((e): boolean => e.id === this._entry);
        const runs = trace.filter((r: TraceRecord): boolean => r.entry === this._entry).reverse();

        body.append(jQuery('<h6 class="mb-2"/>').append(
            Html.text(entry?.name ?? entry?.type ?? this._entry),
            ' ',
            Html.muted(`${entry?.type ?? ''} · ${this._entry} · ${I18n.t('%d run(s)', runs.length)}`)
        ));

        if (runs.length === 0) {
            body.append(Html.text(I18n.t('No runs of this entry in the recorded data.'), 'div', 'text-muted'));
            return;
        }

        const selected = runs.find((r: TraceRecord): boolean => EntryRunsPanel.key(r) === this._run) ?? runs[0];
        const row = jQuery('<div class="row g-3"/>').appendTo(body);
        const list = jQuery('<div class="col-lg-4"/>').appendTo(row);
        const detail = jQuery('<div class="col-lg-8"/>').appendTo(row);
        const group = jQuery('<div class="list-group list-group-flush ft-runs"/>').appendTo(list);

        for (const run of runs.slice(0, EntryRunsPanel.MAX_RUNS)) {
            const item = jQuery('<button type="button" class="list-group-item list-group-item-action py-1"/>').appendTo(group);

            item.toggleClass('active', run === selected);
            item.append(
                jQuery('<div class="d-flex justify-content-between"/>').append(
                    Html.text(Format.timeMs(run.at), 'span', 'ft-small'),
                    Html.text(Format.ms(run.ms), 'span', 'ft-small')
                ),
                jQuery('<div class="ft-small d-flex justify-content-between"/>').append(
                    jQuery('<span/>').append(
                        EntryRunsPanel._kind(run),
                        run.ports === undefined ? '' : Html.text(` → ${[...new Set(run.ports)].join(', ')}`, 'span', 'text-muted')
                    ),
                    Html.text(EntryRunsPanel.shortToken(run.token), 'span', 'font-monospace text-muted').attr('title', run.token)
                )
            );
            item.on('click', (): void => {
                this._run = EntryRunsPanel.key(run);
                this._render();
            });
        }

        if (runs.length > EntryRunsPanel.MAX_RUNS) {
            list.append(Html.text(I18n.t('%d of %d runs shown (newest).', EntryRunsPanel.MAX_RUNS, runs.length), 'div', 'text-muted ft-small mt-1'));
        }

        this._renderRun(detail, selected, mode);
    }

    /**
     * Input / output of one run.
     * @param {JQuery} detail
     * @param {TraceRecord} run
     * @param {TraceMode} mode
     * @protected
     */
    protected _renderRun(detail: JQuery, run: TraceRecord, mode: TraceMode): void {
        const facts = jQuery('<div class="ft-small mb-2"/>').appendTo(detail);

        facts.append(
            EntryRunsPanel._kind(run),
            Html.text(` · ${Format.dateTime(run.at)} · ${I18n.t('token %s', run.token)} · ${Format.ms(run.ms)}`, 'span', 'text-muted')
        );

        if (run.ports !== undefined) {
            const counts = new Map<string, number>();

            for (const port of run.ports) {
                counts.set(port, (counts.get(port) ?? 0) + 1);
            }

            facts.append(Html.text(` · ${I18n.t('ports')} ${[...counts].map(([p, n]): string => n > 1 ? `${p} ×${n}` : p).join(', ')}`, 'span', 'text-muted'));
        }

        if (run.message !== undefined) {
            // several lines (e.g. console output of a Code entry) keep their line breaks
            const lines = run.message.includes('\n') ? ' ft-mono ft-pre' : '';

            detail.append(Html.text(run.message, 'div', run.kind === 'stop' || run.kind === 'retry' ? `alert alert-warning py-1 px-2 ft-small${lines}` : `ft-small mb-2${lines}`));
        }

        if (run.params === undefined) {
            detail.append(Html.text(mode === TraceMode.params ?
                I18n.t('This run was recorded without data.') :
                I18n.t('Data is not recorded: set "Run data" to "Steps with input and output data" in the workflow settings.'), 'div', 'text-muted'));
            return;
        }

        if (run.output !== undefined) {
            detail.append(EntryRunsPanel._changes(run.params, run.output));
        }

        const cols = jQuery('<div class="row g-2"/>').appendTo(detail);
        const input = jQuery('<div class="col-md-6"/>').appendTo(cols);
        const output = jQuery('<div class="col-md-6"/>').appendTo(cols);

        input.append(Html.text(I18n.t('Input'), 'div', 'fw-semibold ft-small mb-1'), Html.json(run.params, '360px'));
        output.append(Html.text(I18n.t('Output'), 'div', 'fw-semibold ft-small mb-1'));

        if (run.output === undefined) {
            output.append(Html.text(run.ports !== undefined && run.ports.length > 1 ?
                I18n.t('Split into %d tokens: see the runs of the next entry.', run.ports.length) :
                I18n.t('No output (the token stopped or was absorbed).'), 'div', 'text-muted ft-small'));
        } else {
            output.append(Html.json(run.output, '360px'));
        }
    }

    /**
     * Changes line.
     * @param {Record<string, unknown>} input
     * @param {Record<string, unknown>} output
     * @returns {JQuery}
     * @protected
     */
    protected static _changes(input: Record<string, unknown>, output: Record<string, unknown>): JQuery {
        const line = jQuery('<div class="ft-small mb-2"/>').append(Html.text(`${I18n.t('Changes')}: `, 'span', 'fw-semibold'));
        const changes = EntryRunsPanel.diff(input, output);
        const style = {'+': 'text-bg-success', '~': 'text-bg-warning', '-': 'text-bg-danger'};

        if (changes.length === 0) {
            return line.append(Html.muted(I18n.t('none (passed on unchanged)')));
        }

        for (const {key, change} of changes.slice(0, 20)) {
            line.append(Html.text(`${change} ${key}`, 'span', `badge ${style[change]} me-1 font-monospace`));
        }

        if (changes.length > 20) {
            line.append(Html.muted(I18n.t('+%d more', changes.length - 20)));
        }

        return line;
    }

    /**
     * Kind badge.
     * @param {TraceRecord} run
     * @returns {JQuery}
     * @protected
     */
    protected static _kind(run: TraceRecord): JQuery {
        const style: Record<string, string> = {
            emit: 'text-bg-success',
            end: 'text-bg-success',
            wait: 'text-bg-warning',
            stop: 'text-bg-danger',
            retry: 'text-bg-warning',
            cancel: 'text-bg-dark'
        };

        return Html.text(run.kind, 'span', `badge ${style[run.kind] ?? 'text-bg-secondary'}`);
    }

}