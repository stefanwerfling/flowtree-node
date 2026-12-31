import {I18n} from './inc/I18n/I18n';
import {PageLoader} from './inc/PageLoader';
import {DropdownFix} from './inc/Utils/DropdownFix';

/**
 * Boot the single page app on the bambooo v2 shell (the wrapper mounts into .app-wrapper).
 */
const boot = async(): Promise<void> => {
    I18n.init();
    DropdownFix.install();
    await PageLoader.getInstance().loadStart();
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', (): void => {
        boot().then();
    });
} else {
    boot().then();
}