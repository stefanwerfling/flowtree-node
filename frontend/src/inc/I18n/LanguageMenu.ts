import {type ActionListItem2, NotificationBell2, type NavbarPosition2} from 'bambooo';
import {I18n, type I18nLanguage} from './I18n';

/**
 * Navbar language menu (a bambooo NotificationBell without count): the languages, the current one checked.
 */
export class LanguageMenu {

    /**
     * Add the menu.
     * @param {NavbarPosition2} position
     * @returns {NotificationBell2}
     */
    public static add(position: NavbarPosition2): NotificationBell2 {
        return new NotificationBell2(position, {
            icon: 'fas fa-language',
            title: `${I18n.t('Language')}: ${I18n.current().title}`,
            header: I18n.t('Language'),
            load: async(): Promise<ActionListItem2[]> => I18n.LANGUAGES.map((l: I18nLanguage): ActionListItem2 => ({
                id: l.code,
                title: l.title,
                icon: l.code === I18n.current().code ? 'fa-solid fa-check' : 'fa-solid fa-fw',
                onClick: (): void => {
                    if (l.code !== I18n.current().code) {
                        I18n.set(l.code);
                    }
                }
            }))
        });
    }

}