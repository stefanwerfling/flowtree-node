import {
    Card2,
    CardBodyType2,
    DashboardGrid2,
    type DashboardGridItem2,
    DashboardSize2,
    StatTile2
} from 'bambooo';
import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';
import type {NodeInfoResponse, NodeStatsResponse} from 'flowtree-node-schemas';
import {BarChart} from 'jsngraph/chart';
import {DonutChart, type DonutSlice, TrendStat} from 'jsngraph/widget';
import {Node as NodeApi} from '../Api/Node';
import {DashboardLayout} from '../Dashboard/DashboardLayout';
import {I18n} from '../I18n/I18n';
import {Nav} from '../Nav';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';

/**
 * Operator dashboard, a dashboard grid (layout per user, editable): active processes, processes started / failed and
 * user task load and time over a period (with the change vs. the period before and a sparkline), processes per
 * status, runs per day, node and queue (node/info + node/stats), refreshed every 10 s.
 */
export class Dashboard extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'dashboard';

    /**
     * Refresh interval ms.
     */
    public static readonly REFRESH = 10000;

    /**
     * Selectable periods (days).
     */
    public static readonly PERIODS: readonly number[] = [7, 14, 30];

    /**
     * localStorage key of the period.
     */
    public static readonly PERIOD_KEY = 'flowtree-node-dashboard-days';

    /**
     * Status colours of the donut (jsNGraph palette variables).
     */
    public static readonly STATUS_COLOR: Readonly<Record<string, string>> = {
        [ProcessStatus.new]: 'var(--wg-c6)',
        [ProcessStatus.running]: 'var(--wg-c1)',
        [ProcessStatus.waiting]: 'var(--wg-c3)',
        [ProcessStatus.ended]: 'var(--wg-c4)',
        [ProcessStatus.failed]: 'var(--wg-c2)',
        [ProcessStatus.aborted]: 'var(--wg-muted)'
    };

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Dashboard.NAME;

    /**
     * Period in days.
     * @protected
     */
    protected _days: number = 14;

    /**
     * Tiles.
     * @protected
     */
    protected _activeTile: StatTile2 | null = null;
    protected _tasksTile: StatTile2 | null = null;

    /**
     * Trend widgets.
     * @protected
     */
    protected _started: TrendStat | null = null;
    protected _failed: TrendStat | null = null;
    protected _taskTime: TrendStat | null = null;

    /**
     * Charts.
     * @protected
     */
    protected _donut: DonutChart | null = null;
    protected _runs: BarChart | null = null;

    /**
     * Cards.
     * @protected
     */
    protected _nodeCard: Card2 | null = null;
    protected _queueCard: Card2 | null = null;
    protected _runsCard: Card2 | null = null;

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Dashboard'));
        this._days = Dashboard._storedDays();

        const theme = jQuery('html').attr('data-bs-theme') === 'dark' ? 'dark' : 'light';
        const items: DashboardGridItem2[] = [];

        this._activeTile = new StatTile2({label: I18n.t('Active processes'), icon: 'fa-solid fa-gears', color: 'primary'});
        items.push({id: 'active', size: DashboardSize2.S, title: I18n.t('Active processes'), content: this._activeTile});

        const started = Dashboard._trendTile(I18n.t('Processes started'), 'fa-solid fa-play', 'success');

        this._started = new TrendStat(started.getSlot().get(0) as HTMLElement, Dashboard._trendOptions(theme, 'up', 'var(--wg-c4)'));
        items.push({id: 'started', size: DashboardSize2.S, title: I18n.t('Processes started'), content: started});

        const failed = Dashboard._trendTile(I18n.t('Processes failed'), 'fa-solid fa-triangle-exclamation', 'danger');

        this._failed = new TrendStat(failed.getSlot().get(0) as HTMLElement, Dashboard._trendOptions(theme, 'down', 'var(--wg-c2)'));
        items.push({id: 'failed', size: DashboardSize2.S, title: I18n.t('Processes failed'), content: failed});

        this._tasksTile = new StatTile2({label: I18n.t('Open user tasks'), icon: 'fa-solid fa-user-check', color: 'info'});
        items.push({id: 'tasks', size: DashboardSize2.S, title: I18n.t('Open user tasks'), content: this._tasksTile});

        const taskTime = Dashboard._trendTile(I18n.t('Average task time'), 'fa-solid fa-stopwatch', 'warning');

        this._taskTime = new TrendStat(taskTime.getSlot().get(0) as HTMLElement, {
            ...Dashboard._trendOptions(theme, 'down', 'var(--wg-c3)'),
            sparkHeight: 0,
            format: (v: number): string => v <= 0 ? '–' : Format.duration(v)
        });
        items.push({id: 'tasktime', size: DashboardSize2.S, title: I18n.t('Average task time'), content: taskTime});

        for (const trend of [this._started, this._failed, this._taskTime]) {
            Dashboard._inkVars(trend);
        }

        const statusCard = Dashboard._card(I18n.t('Processes per status'));
        const donutBox = jQuery('<div class="p-3"/>').appendTo(statusCard.getBodyElement());

        this._donut = new DonutChart(donutBox.get(0) as HTMLElement, {theme: theme, centerLabel: I18n.t('Processes'), legend: 'right', size: 180});
        Dashboard._inkVars(this._donut);
        items.push({id: 'status', size: DashboardSize2.M, title: I18n.t('Processes per status'), content: statusCard});

        this._runsCard = Dashboard._card(I18n.t('Runs per day'));

        const runsBox = jQuery('<div class="p-2" style="height: 240px"/>').appendTo(this._runsCard.getBodyElement());

        this._runs = new BarChart(runsBox.get(0) as HTMLElement, {theme: theme, legend: true, yFormat: (v: number): string => `${Math.round(v)}`});
        items.push({id: 'runs', size: DashboardSize2.M, title: I18n.t('Runs per day'), content: this._runsCard});

        this._nodeCard = Dashboard._card(I18n.t('Node'));
        items.push({id: 'node', size: DashboardSize2.M, title: I18n.t('Node'), content: this._nodeCard});

        this._queueCard = Dashboard._card(I18n.t('Execution queue'));
        items.push({id: 'queue', size: DashboardSize2.M, title: I18n.t('Execution queue'), content: this._queueCard});

        const grid = new DashboardGrid2({items: items});
        const layout = new DashboardLayout(Dashboard.NAME, grid);
        const tools = layout.addTools(this.getContent().getContentFluidElement(), (): void => {
            Nav.load(new Dashboard()).then();
        });

        tools.prepend(this._periodButtons());
        this.getContent().getContentFluidElement().append(grid.getElement());

        await this._reload();

        const timer = window.setInterval((): void => {
            this._reload().then();
        }, Dashboard.REFRESH);

        this._onUnload((): void => {
            window.clearInterval(timer);
            this._started?.destroy();
            this._failed?.destroy();
            this._taskTime?.destroy();
            this._donut?.destroy();
            this._runs?.destroy();
        });
    }

    /**
     * Stored period (default 14 days).
     * @returns {number}
     * @protected
     */
    protected static _storedDays(): number {
        try {
            const days = Number(localStorage.getItem(Dashboard.PERIOD_KEY));

            return Dashboard.PERIODS.includes(days) ? days : 14;
        } catch {
            return 14;
        }
    }

    /**
     * Period buttons (7 / 14 / 30 days).
     * @returns {JQuery}
     * @protected
     */
    protected _periodButtons(): JQuery {
        const group = jQuery('<div class="btn-group btn-group-sm me-auto" role="group"/>');

        for (const days of Dashboard.PERIODS) {
            jQuery('<button type="button" class="btn btn-outline-primary"/>')
            .text(I18n.t('%d days', days))
            .toggleClass('active', days === this._days)
            .on('click', (e: JQuery.ClickEvent): void => {
                this._days = days;
                group.children().removeClass('active');
                jQuery(e.currentTarget).addClass('active');

                try {
                    localStorage.setItem(Dashboard.PERIOD_KEY, `${days}`);
                } catch {
                    // only this page view
                }

                this._reload().then();
            })
            .appendTo(group);
        }

        return group;
    }

    /**
     * Card of a grid cell.
     * @param {string} title
     * @returns {Card2}
     * @protected
     */
    protected static _card(title: string): Card2 {
        const card = new Card2({title: title, bodyType: CardBodyType2.none});

        card.getElement().addClass('h-100 mb-0');
        card.getBodyElement().addClass('p-0');

        return card;
    }

    /**
     * Tile frame of a TrendStat (label + icon; the TrendStat shows the number).
     * @param {string} label
     * @param {string} icon
     * @param {string} color
     * @returns {StatTile2}
     * @protected
     */
    protected static _trendTile(label: string, icon: string, color: string): StatTile2 {
        const tile = new StatTile2({label: label, icon: icon, color: color});

        tile.setValue('');
        tile.getSlot().removeClass('pt-2 mt-auto');

        return tile;
    }

    /**
     * Options of a TrendStat in a tile.
     * @param {string} theme
     * @param {string} good
     * @param {string} color
     * @returns {object}
     * @protected
     */
    protected static _trendOptions(theme: 'dark' | 'light', good: 'up' | 'down', color: string): ConstructorParameters<typeof TrendStat>[1] {
        return {theme: theme, good: good, color: color, deltaMode: 'abs', size: 30};
    }

    /**
     * Text colours of a jsNGraph widget from Bootstrap.
     * @param {DonutChart|TrendStat} widget
     * @protected
     */
    protected static _inkVars(widget: DonutChart | TrendStat): void {
        widget.setStyleVars({ink: 'var(--bs-body-color)', muted: 'var(--bs-secondary-color)'});
    }

    /**
     * Sum of the values.
     * @param {number[]} values
     * @returns {number}
     * @protected
     */
    protected static _sum(values: number[]): number {
        return values.reduce((a: number, b: number): number => a + b, 0);
    }

    /**
     * Load node/info + node/stats and render.
     * @protected
     */
    protected async _reload(): Promise<void> {
        let info: NodeInfoResponse;
        let stats: NodeStatsResponse;

        try {
            [info, stats] = await Promise.all([NodeApi.info(), NodeApi.stats(this._days)]);
        } catch (e) {
            Toast.error(e);
            return;
        }

        this._renderTiles(info, stats);
        this._renderStatus(info);
        this._renderRuns(stats);
        this._renderNode(info);
        this._renderQueue(info);
    }

    /**
     * Counter and trend tiles.
     * @param {NodeInfoResponse} info
     * @param {NodeStatsResponse} stats
     * @protected
     */
    protected _renderTiles(info: NodeInfoResponse, stats: NodeStatsResponse): void {
        const count = (status: string): number => info.processes[status] ?? 0;
        const vs = I18n.t('vs. previous %d days', stats.days);

        this._activeTile?.setValue(count(ProcessStatus.running) + count(ProcessStatus.waiting) + count(ProcessStatus.new));
        this._activeTile?.setHint(I18n.t('%d running, %d waiting', count(ProcessStatus.running), count(ProcessStatus.waiting)));

        this._started?.setValue(Dashboard._sum(stats.started), stats.previous.started, stats.started);
        this._started?.setLabel(vs);
        this._failed?.setValue(Dashboard._sum(stats.failed), stats.previous.failed, stats.failed);
        this._failed?.setLabel(vs);

        this._tasksTile?.setValue(stats.tasks.open + stats.tasks.claimed);
        this._tasksTile?.setValueColor(stats.tasks.overdue > 0 ? 'danger' : '');
        this._tasksTile?.setHint(I18n.t('%d claimed, %d overdue', stats.tasks.claimed, stats.tasks.overdue));

        this._taskTime?.setValue(stats.avgTaskSeconds ?? 0, stats.avgTaskSeconds === null ? null : stats.previous.avgTaskSeconds);
        this._taskTime?.setLabel(I18n.t('%d tasks done', Dashboard._sum(stats.tasksDone)));
    }

    /**
     * Donut of the processes per status (all statuses, also those with 0).
     * @param {NodeInfoResponse} info
     * @protected
     */
    protected _renderStatus(info: NodeInfoResponse): void {
        const statuses = new Set<string>([...Object.values(ProcessStatus), ...Object.keys(info.processes)]);
        const slices: DonutSlice[] = [...statuses].map((status: string): DonutSlice => ({
            label: StatusStyle.processLabel(status),
            value: info.processes[status] ?? 0,
            color: Dashboard.STATUS_COLOR[status] ?? 'var(--wg-c5)'
        }));

        this._donut?.setSlices(slices);
    }

    /**
     * Bars of the processes started / ended / failed per day.
     * @param {NodeStatsResponse} stats
     * @protected
     */
    protected _renderRuns(stats: NodeStatsResponse): void {
        const days = stats.started.map((_v: number, i: number): string => new Date(stats.since + ((i + 1) * 86400000) - 1)
        .toLocaleDateString(I18n.locale(), {day: '2-digit', month: '2-digit'}));

        this._runs?.setData([{series: [
            {name: I18n.t('Started'), values: stats.started, color: '#1597c4'},
            {name: I18n.t('Ended'), values: stats.ended, color: '#12a86b'},
            {name: I18n.t('Failed'), values: stats.failed, color: '#e0365a'}
        ]}], days);
    }

    /**
     * Key/value table.
     * @param {[string, JQuery|string][]} rows
     * @returns {JQuery}
     * @protected
     */
    protected _table(rows: [string, JQuery | string][]): JQuery {
        const table = jQuery('<table class="table table-sm mb-0"/>');
        const body = jQuery('<tbody/>').appendTo(table);

        for (const [key, value] of rows) {
            const tr = jQuery('<tr/>').appendTo(body);
            Html.text(key, 'th').attr('style', 'width:45%').addClass('ps-3').appendTo(tr);
            jQuery('<td/>').append(typeof value === 'string' ? Html.text(value) : value).appendTo(tr);
        }

        return table;
    }

    /**
     * Node card.
     * @param {NodeInfoResponse} info
     * @protected
     */
    protected _renderNode(info: NodeInfoResponse): void {
        this._nodeCard?.getBodyElement().empty().append(this._table([
            [I18n.t('Node id'), Html.code(info.node)],
            [I18n.t('Version'), info.version],
            [I18n.t('Uptime'), Format.duration(info.uptime)],
            [I18n.t('Entry types'), `${info.entryTypes}`],
            [I18n.t('Workflows'), `${info.workflows}`]
        ]));
    }

    /**
     * Queue card.
     * @param {NodeInfoResponse} info
     * @protected
     */
    protected _renderQueue(info: NodeInfoResponse): void {
        this._queueCard?.getBodyElement().empty().append(this._table([
            [I18n.t('Ready'), `${info.queue.ready}`],
            [I18n.t('Delayed'), `${info.queue.delayed}`],
            [I18n.t('Pending (leased)'), `${info.queue.pending}`],
            [I18n.t('Dead'), `${info.queue.dead}`]
        ]));
    }

}