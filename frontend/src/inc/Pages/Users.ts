import {Badge2, BadgeType2, ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2} from 'bambooo';
import type {GroupEntry, UserEntry} from 'flowtree-node-schemas';
import {Group as GroupApi} from '../Api/Group';
import {GroupDialog} from '../Admin/GroupDialog';
import {User as UserApi} from '../Api/User';
import {UserDialog} from '../Admin/UserDialog';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {I18n} from '../I18n/I18n';

/**
 * User administration.
 */
export class Users extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'users';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Users.NAME;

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
     * Group card.
     * @protected
     */
    protected _groupCard: Card2 | null = null;

    /**
     * Group table.
     * @protected
     */
    protected _groupTable: SimpleTable | null = null;

    /**
     * Users of the last load (group dialog).
     * @protected
     */
    protected _users: UserEntry[] = [];

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Users'));

        this._card = new Card2({title: I18n.t('Users'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        const add = new ButtonDefault2({title: I18n.t('New user'), icon: 'fa-user-plus', btnClass: ButtonClass2.primary});
        add.setOnClickFn((): void => {
            UserDialog.open(null, (): void => {
                this._reload().then();
            });
        });
        add.appendTo(this._card.getToolsElement());

        this._table = new SimpleTable([I18n.t('User name'), I18n.t('Role'), I18n.t('State'), I18n.t('Created'), I18n.t('Id'), '']);
        this._card.getBodyElement().append(this._table.getResponsiveElement());

        this._groupCard = new Card2({title: I18n.t('Groups'), bodyType: CardBodyType2.table});
        this._groupCard.appendTo(this._addColumn());

        const addGroup = new ButtonDefault2({title: I18n.t('New group'), icon: 'fa-users-rectangle', btnClass: ButtonClass2.primary});

        addGroup.setOnClickFn((): void => {
            GroupDialog.open(null, this._users, (): void => {
                this._reload().then();
            });
        });
        addGroup.appendTo(this._groupCard.getToolsElement());

        this._groupTable = new SimpleTable([I18n.t('Group'), I18n.t('Description'), I18n.t('Members'), '']);
        this._groupCard.getBodyElement().append(this._groupTable.getResponsiveElement());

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
            const list = await UserApi.list();

            this._users = list;
            table.clear();

            for (const user of list.sort((a, b): number => a.username.localeCompare(b.username))) {
                this._renderRow(table, user);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }

        await this._reloadGroups();
    }

    /**
     * Load the groups.
     * @protected
     */
    protected async _reloadGroups(): Promise<void> {
        const table = this._groupTable;

        if (table === null) {
            return;
        }

        this._groupCard?.showLoading();

        try {
            const groups = await GroupApi.list();
            const names = new Map(this._users.map((u: UserEntry): [string, string] => [u.id, u.username]));

            table.clear();

            for (const group of groups) {
                this._renderGroupRow(table, group, names);
            }

            if (groups.length === 0) {
                table.setEmpty(I18n.t('No groups yet. Groups are used as assignees of user tasks.'));
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._groupCard?.hideLoading();
        }
    }

    /**
     * One group row.
     * @param {SimpleTable} table
     * @param {GroupEntry} group
     * @param {Map<string, string>} names user names by id
     * @protected
     */
    protected _renderGroupRow(table: SimpleTable, group: GroupEntry, names: Map<string, string>): void {
        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});

        menu.addMenuItem(I18n.t('Edit'), (): void => {
            GroupDialog.open(group, this._users, (): void => {
                this._reload().then();
            });
        }, 'fa-solid fa-pen');

        menu.addMenuItem(I18n.t('Delete'), (): void => {
            Confirm.ask(I18n.t('Delete group'), I18n.t('Delete group %s? Tasks assigned to it keep the name.', group.name), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                if (!ok) {
                    return;
                }

                try {
                    await GroupApi.delete(group.id);
                    Toast.success(I18n.t('Group deleted'));
                } catch (e) {
                    Toast.error(e);
                }

                await this._reload();
            });
        }, 'fa-solid fa-trash');

        const members = group.members.map((id: string): string => names.get(id) ?? id).sort();

        table.addRow([
            Html.text(group.name),
            Html.text(group.description),
            members.length === 0 ? Html.muted(I18n.t('none')) : Html.text(members.join(', ')),
            menu.getElement()
        ]);
    }

    /**
     * One row.
     * @param {SimpleTable} table
     * @param {UserEntry} user
     * @protected
     */
    protected _renderRow(table: SimpleTable, user: UserEntry): void {
        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});
        const own = Session.getUser()?.id === user.id;

        menu.addMenuItem(I18n.t('Edit'), (): void => {
            UserDialog.open(user, (): void => {
                this._reload().then();
            });
        }, 'fa-solid fa-pen');

        if (!own) {
            menu.addMenuItem(I18n.t('Delete'), (): void => {
                Confirm.ask(I18n.t('Delete user'), I18n.t('Delete user %s?', user.username), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await UserApi.delete(user.id);
                        Toast.success(I18n.t('User deleted'));
                    } catch (e) {
                        Toast.error(e);
                    }

                    await this._reload();
                });
            }, 'fa-solid fa-trash');
        }

        const name = jQuery('<span/>').append(Html.text(user.username));

        if (own) {
            name.append(' ', Html.muted(I18n.t('(you)')));
        }

        table.addRow([
            name,
            new Badge2({text: user.role, type: BadgeType2.info}).getElement(),
            new Badge2({text: user.disabled ? I18n.t('disabled') : I18n.t('active'), type: user.disabled ? BadgeType2.secondary : BadgeType2.success}).getElement(),
            Format.dateTime(user.created),
            Html.code(user.id),
            menu.getElement()
        ]);
    }

}