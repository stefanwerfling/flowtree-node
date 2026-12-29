import {Badge2, BadgeType2, ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2} from 'bambooo';
import {type PeerEntry, Right} from 'flowtree-node-schemas';
import {Peer as PeerApi} from '../Api/Peer';
import {PeerDialog} from '../Admin/PeerDialog';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';

/**
 * Federation peers: other nodes this node sends steps to and accepts steps from (keys never leave the server).
 */
export class Peers extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'peers';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Peers.NAME;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * Table.
     * @protected
     */
    protected _table: SimpleTable | null = null;

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle('Peers');

        this._card = new Card2({title: 'Federation peers', bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        if (Session.hasRight(Right.peer_admin)) {
            const announce = new ButtonDefault2({title: 'Send hello', icon: 'fa-solid fa-satellite-dish', btnClass: ButtonClass2.default});
            announce.setOnClickFn((): void => {
                PeerApi.announce().then(async(msg: string): Promise<void> => {
                    Toast.success(msg);
                    await this._reload();
                }, (e: unknown): void => Toast.error(e));
            });
            announce.appendTo(this._card.getToolsElement());

            const add = new ButtonDefault2({title: 'New peer', icon: 'fa-plus', btnClass: ButtonClass2.primary});
            add.setOnClickFn((): void => {
                PeerDialog.open(null, (): void => {
                    this._reload().then();
                });
            });
            add.appendTo(this._card.getToolsElement());
        }

        this._table = new SimpleTable(['Node', 'URL', 'State', 'Load', 'Entry types', 'Allowed here', 'Keys', 'Last seen', '']);
        this._card.getBodyElement().append(this._table.getResponsiveElement());

        await this._reload();
    }

    /**
     * Load the list.
     * @protected
     */
    protected async _reload(): Promise<void> {
        const table = this._table;

        if (table === null) {
            return;
        }

        this._card?.showLoading();

        try {
            const data = await PeerApi.list();
            table.clear();
            this._card?.setTitle(`Federation peers of ${data.self}`);

            if (data.list.length === 0) {
                table.setEmpty('No peers. Steps run on this node only.');
            }

            for (const peer of data.list) {
                this._renderRow(table, peer);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * One row.
     * @param {SimpleTable} table
     * @param {PeerEntry} peer
     * @protected
     */
    protected _renderRow(table: SimpleTable, peer: PeerEntry): void {
        let actions: JQuery | null = null;

        if (Session.hasRight(Right.peer_admin)) {
            const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});

            menu.addMenuItem('Edit', (): void => {
                PeerDialog.open(peer, (): void => {
                    this._reload().then();
                });
            }, 'fa-solid fa-pen');

            menu.addMenuItem('Delete', (): void => {
                Confirm.ask('Delete peer', `Delete peer ${peer.id}? Steps are no longer routed to it and its requests are rejected.`, 'Delete', true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await PeerApi.delete(peer.id);
                        Toast.success('Peer deleted');
                    } catch (e) {
                        Toast.error(e);
                    }

                    await this._reload();
                });
            }, 'fa-solid fa-trash');

            actions = menu.getElement();
        }

        const state = peer.state;
        let badge: Badge2;

        if (!peer.enabled) {
            badge = new Badge2({text: 'disabled', type: BadgeType2.secondary});
        } else if (state === null) {
            badge = new Badge2({text: 'never seen', type: BadgeType2.warning});
        } else if (state.online) {
            badge = new Badge2({text: state.draining ? 'draining' : 'online', type: state.draining ? BadgeType2.warning : BadgeType2.success});
        } else {
            badge = new Badge2({text: 'offline', type: BadgeType2.danger});
        }

        const types = state === null ? [] : Object.keys(state.handlers).sort();
        const keys = [peer.hasKeyOut ? 'out' : null, peer.hasKeyIn ? 'in' : null].filter((k): k is string => k !== null);

        table.addRow([
            Html.code(peer.id),
            peer.url,
            badge.getElement(),
            state === null ? '' : `${Math.round(state.load * 100)} %`,
            types.length === 0 ? Html.muted('-') : Html.text(types.join(', ')),
            peer.entryTypes === null ? Html.muted('all') : peer.entryTypes.join(', '),
            keys.length === 2 ? 'in + out' : Html.text(keys.length === 0 ? 'missing' : `${keys[0] ?? ''} only`, 'span', 'text-danger'),
            state === null ? '' : Format.dateTime(state.seen),
            actions
        ]);
    }

}