import {BadgeType2} from 'bambooo';
import {ProcessStatus, StopReason} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../I18n/I18n';

/**
 * Badge styles and labels of process states and stop reasons.
 */
export class StatusStyle {

    /**
     * Badge type of a process status.
     * @param {string} status
     * @returns {BadgeType2}
     */
    public static process(status: string): BadgeType2 {
        switch (status) {
            case ProcessStatus.running:
                return BadgeType2.primary;

            case ProcessStatus.waiting:
                return BadgeType2.warning;

            case ProcessStatus.ended:
                return BadgeType2.success;

            case ProcessStatus.failed:
                return BadgeType2.danger;

            case ProcessStatus.aborted:
                return BadgeType2.dark;
        }

        return BadgeType2.secondary;
    }

    /**
     * Label of a process status (unknown values as they are).
     * @param {string} status
     * @returns {string}
     */
    public static processLabel(status: string): string {
        switch (status) {
            case ProcessStatus.new:
                return I18n.t('new');

            case ProcessStatus.running:
                return I18n.t('running');

            case ProcessStatus.waiting:
                return I18n.t('waiting');

            case ProcessStatus.ended:
                return I18n.t('ended');

            case ProcessStatus.failed:
                return I18n.t('failed');

            case ProcessStatus.aborted:
                return I18n.t('aborted');
        }

        return status;
    }

    /**
     * Label of a token stop reason (unknown values as they are).
     * @param {string} reason
     * @returns {string}
     */
    public static reasonLabel(reason: string): string {
        switch (reason) {
            case StopReason.error:
                return I18n.t('error');

            case StopReason.breakpoint:
                return I18n.t('breakpoint');

            case StopReason.wait:
                return I18n.t('wait');

            case StopReason.remote:
                return I18n.t('remote');

            case StopReason.guard:
                return I18n.t('guard');

            case StopReason['missing-port']:
                return I18n.t('missing port');

            case StopReason['node-missing']:
                return I18n.t('node missing');

            case StopReason.aborted:
                return I18n.t('aborted');
        }

        return reason;
    }

}