import {Badge2, ButtonClass2, ButtonDefault2, Card2, CardBodyType2, ContentColSize2, ContentCol2, ContentRow2} from 'bambooo';
import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';
import type {NodeInfoResponse} from 'flowtree-node-schemas';
import {Node as NodeApi} from '../Api/Node';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';

/**
 * Dashboard: node id, version, uptime, processes per status, queue counters (node/info), refreshed every 10 s.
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
     * Name.
     * @protected
     */
    protected override _name: string = Dashboard.NAME;

    /**
     * Cards.
     * @protected
     */
    protected _nodeCard: Card2 | null = null;

    /**
     * Process card.
     * @protected
     */
    protected _processCard: Card2 | null = null;

    /**
     * Queue card.
     * @protected
     */
    protected _queueCard: Card2 | null = null;

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle('Dashboard');

        const row = new ContentRow2(this.getContent());

        this._nodeCard = new Card2({title: 'Node', bodyType: CardBodyType2.none});
        this._nodeCard.appendTo(new ContentCol2(row, ContentColSize2.colLg4).getElement());

        this._processCard = new Card2({title: 'Processes', bodyType: CardBodyType2.none});
        this._processCard.appendTo(new ContentCol2(row, ContentColSize2.colLg4).getElement());

        this._queueCard = new Card2({title: 'Execution queue', bodyType: CardBodyType2.none});
        this._queueCard.appendTo(new ContentCol2(row, ContentColSize2.colLg4).getElement());

        const refresh = new ButtonDefault2({title: 'Refresh', icon: 'fa-rotate', btnClass: ButtonClass2.tool});
        refresh.setOnClickFn((): void => {
            this._reload().then();
        });
        refresh.appendTo(this._nodeCard.getToolsElement());

        await this._reload();

        const timer = window.setInterval((): void => {
            this._reload().then();
        }, Dashboard.REFRESH);

        this._onUnload((): void => {
            window.clearInterval(timer);
        });
    }

    /**
     * Load node/info and render.
     * @protected
     */
    protected async _reload(): Promise<void> {
        let info: NodeInfoResponse;

        try {
            info = await NodeApi.info();
        } catch (e) {
            Toast.error(e);
            return;
        }

        this._renderNode(info);
        this._renderProcesses(info);
        this._renderQueue(info);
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
            Html.text(key, 'th').attr('style', 'width:45%').appendTo(tr);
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
            ['Node id', Html.code(info.node)],
            ['Version', info.version],
            ['Uptime', Format.duration(info.uptime)],
            ['Entry types', `${info.entryTypes}`],
            ['Workflows', `${info.workflows}`]
        ]));
    }

    /**
     * Process card (all statuses, also those with 0).
     * @param {NodeInfoResponse} info
     * @protected
     */
    protected _renderProcesses(info: NodeInfoResponse): void {
        const rows: [string, JQuery | string][] = [];
        const statuses = new Set<string>([...Object.values(ProcessStatus), ...Object.keys(info.processes)]);
        let total = 0;

        for (const status of statuses) {
            const count = info.processes[status] ?? 0;
            total += count;
            rows.push([status, new Badge2({text: `${count}`, type: StatusStyle.process(status)}).getElement()]);
        }

        rows.push(['total', `${total}`]);

        this._processCard?.getBodyElement().empty().append(this._table(rows));
    }

    /**
     * Queue card.
     * @param {NodeInfoResponse} info
     * @protected
     */
    protected _renderQueue(info: NodeInfoResponse): void {
        this._queueCard?.getBodyElement().empty().append(this._table([
            ['Ready', `${info.queue.ready}`],
            ['Delayed', `${info.queue.delayed}`],
            ['Pending (leased)', `${info.queue.pending}`],
            ['Dead', `${info.queue.dead}`]
        ]));
    }

}