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
import {I18n} from '../I18n/I18n';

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
        this._setTitle(I18n.t('Peers'));

        this._card = new Card2({title: I18n.t('Federation peers'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        if (Session.hasRight(Right.peer_admin)) {
            const announce = new ButtonDefault2({title: I18n.t('Send hello'), icon: 'fa-solid fa-satellite-dish', btnClass: ButtonClass2.default});
            announce.setOnClickFn((): void => {
                PeerApi.announce().then(async(msg: string): Promise<void> => {
                    Toast.success(msg);
                    await this._reload();
                }, (e: unknown): void => Toast.error(e));
            });
            announce.appendTo(this._card.getToolsElement());

            const add = new ButtonDefault2({title: I18n.t('New peer'), icon: 'fa-plus', btnClass: ButtonClass2.primary});
            add.setOnClickFn((): void => {
                PeerDialog.open(null, (): void => {
                    this._reload().then();
                });
            });
            add.appendTo(this._card.getToolsElement());
        }

        this._table = new SimpleTable([I18n.t('Node'), I18n.t('URL'), I18n.t('State'), I18n.t('Load'), I18n.t('Entry types'), I18n.t('Allowed here'), I18n.t('Keys'), I18n.t('Last seen'), '']);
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
            this._card?.setTitle(I18n.t('Federation peers of %s', data.self));

            if (data.list.length === 0) {
                table.setEmpty(I18n.t('No peers. Steps run on this node only.'));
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

            menu.addMenuItem(I18n.t('Edit'), (): void => {
                PeerDialog.open(peer, (): void => {
                    this._reload().then();
                });
            }, 'fa-solid fa-pen');

            menu.addMenuItem(I18n.t('Delete'), (): void => {
                Confirm.ask(I18n.t('Delete peer'), I18n.t('Delete peer %s? Steps are no longer routed to it and its requests are rejected.', peer.id), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await PeerApi.delete(peer.id);
                        Toast.success(I18n.t('Peer deleted'));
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
            badge = new Badge2({text: I18n.t('disabled'), type: BadgeType2.secondary});
        } else if (state === null) {
            badge = new Badge2({text: I18n.t('never seen'), type: BadgeType2.warning});
        } else if (state.online) {
            badge = new Badge2({text: state.draining ? I18n.t('draining') : I18n.t('online'), type: state.draining ? BadgeType2.warning : BadgeType2.success});
        } else {
            badge = new Badge2({text: I18n.t('offline'), type: BadgeType2.danger});
        }

        const types = state === null ? [] : Object.keys(state.handlers).sort();
        const keys = [peer.hasKeyOut ? 'out' : null, peer.hasKeyIn ? 'in' : null].filter((k): k is string => k !== null);

        table.addRow([
            Html.code(peer.id),
            peer.url,
            badge.getElement(),
            state === null ? '' : `${Math.round(state.load * 100)} %`,
            types.length === 0 ? Html.muted('-') : Html.text(types.join(', ')),
            peer.entryTypes === null ? Html.muted(I18n.t('all')) : peer.entryTypes.join(', '),
            keys.length === 2 ? I18n.t('in + out') : Html.text(keys.length === 0 ? I18n.t('missing') : I18n.t('%s only', keys[0] ?? ''), 'span', 'text-danger'),
            state === null ? '' : Format.dateTime(state.seen),
            actions
        ]);
    }

}