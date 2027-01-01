// New: bell of the messages of the Notify entry
import {type ActionListItem2, BadgeType2, NotificationBell2, type NavbarPosition2} from 'bambooo';
import {type NotificationItem, NotifyLevel} from 'flowtree-node-schemas';
import {Notification as NotificationApi} from '../Api/Notification';
import {I18n} from '../I18n/I18n';
import {TaskEvents} from '../Task/TaskEvents';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';

/**
 * MessageBell - the messages workflows sent to the user (Notify entry), next to the task bell: count of the unread
 * ones, the newest in the dropdown; a click marks it read and opens its process, the footer marks all read. Updated
 * by the live event of the own messages.
 */
export class MessageBell {

    /**
     * Messages in the dropdown.
     */
    public static readonly NEWEST = 8;

    /**
     * Fallback refresh, ms.
     */
    public static readonly INTERVAL = 120000;

    /**
     * Icon per look.
     */
    public static readonly ICONS: Readonly<Record<string, string>> = {
        [NotifyLevel.info]: 'fa-solid fa-circle-info text-info',
        [NotifyLevel.success]: 'fa-solid fa-circle-check text-success',
        [NotifyLevel.warning]: 'fa-solid fa-triangle-exclamation text-warning',
        [NotifyLevel.danger]: 'fa-solid fa-circle-exclamation text-danger'
    };

    /**
     * Bell.
     * @protected
     */
    protected _bell: NotificationBell2;

    /**
     * Refresh soon (several events at once).
     * @protected
     */
    protected _refreshLater: Debounce = new Debounce((): void => {
        this.refresh().then();
    }, 500);

    /**
     * Constructor.
     * @param {NavbarPosition2} position
     * @param {Function} _openProcess
     */
    public constructor(position: NavbarPosition2, protected readonly _openProcess: (id: string) => void) {
        this._bell = new NotificationBell2(position, {
            icon: 'fas fa-envelope',
            title: I18n.t('Messages'),
            header: I18n.t('Newest messages'),
            emptyText: I18n.t('No messages'),
            footer: {
                title: I18n.t('Mark all as read'),
                onClick: (): void => {
                    NotificationApi.read({all: true}).catch((e: unknown): void => {
                        console.error(e);
                    });
                }
            },
            load: async(): Promise<ActionListItem2[]> => this._load()
        });

        this._bell.getElement().addClass('ft-message-bell');

        TaskEvents.onNotification((): void => {
            this._refreshLater.trigger();
        });

        window.setInterval((): void => {
            this.refresh().then();
        }, MessageBell.INTERVAL);
    }

    /**
     * Load the unread count.
     */
    public async refresh(): Promise<void> {
        try {
            const result = await NotificationApi.list({unread: true, limit: 1});

            this._bell.setCount(result.unread, false);
            this._bell.setTitle(I18n.t('Messages: %d unread', result.unread));

            if (this._bell.isOpen()) {
                this._bell.setItems(await this._load());
            }
        } catch (e) {
            console.error(e);
        }
    }

    /**
     * Dropdown item of a message.
     * @param {NotificationItem} item
     * @returns {ActionListItem2}
     * @protected
     */
    protected _item(item: NotificationItem): ActionListItem2 {
        return {
            id: item.id,
            title: item.title,
            subtitle: item.text ?? undefined,
            icon: MessageBell.ICONS[item.level] ?? MessageBell.ICONS[NotifyLevel.info],
            badges: item.read ? [] : [{text: I18n.t('new'), type: BadgeType2.primary}],
            meta: Format.dateTime(item.created),
            onClick: (): void => {
                const open = (): void => {
                    if (item.process !== null) {
                        this._openProcess(item.process);
                    }
                };

                if (item.read) {
                    open();
                    return;
                }

                NotificationApi.read({ids: [item.id]}).then(open).catch((e: unknown): void => {
                    console.error(e);
                    open();
                });
            }
        };
    }

    /**
     * Newest messages.
     * @returns {Promise<ActionListItem2[]>}
     * @protected
     */
    protected async _load(): Promise<ActionListItem2[]> {
        const result = await NotificationApi.list({limit: MessageBell.NEWEST});

        this._bell.setCount(result.unread, false);

        return result.list.map((item: NotificationItem): ActionListItem2 => this._item(item));
    }

}