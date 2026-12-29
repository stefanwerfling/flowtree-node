import {ButtonClass2, ButtonDefault2, Input2, ModalDialogType2, Switch2} from 'bambooo';
import type {PeerEntry, PeerSaveRequest} from 'flowtree-node-schemas';
import {Peer as PeerApi} from '../Api/Peer';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';

/**
 * Create / edit a federation peer. Keys are write only: empty on edit keeps the stored key. The key "to the peer" of
 * this node is the key "from the peer" on the other node and vice versa.
 */
export class PeerDialog {

    /**
     * Open.
     * @param {PeerEntry|null} peer null: new
     * @param {Function} onDone
     */
    public static open(peer: PeerEntry | null, onDone: () => void): void {
        const isNew = peer === null;
        const dialog = new FormDialog({title: Html.text(isNew ? 'New peer' : `Peer ${peer.id}`), size: ModalDialogType2.large});

        const id = new Input2({value: peer?.id ?? '', placeholder: 'node id of the peer, e.g. node-2', readOnly: !isNew});
        const url = new Input2({value: peer?.url ?? '', placeholder: 'https://node-2.example:3000'});
        const enabled = new Switch2({label: 'Enabled', enable: peer?.enabled ?? true});
        const allTypes = new Switch2({label: 'All entry types', enable: peer === null || peer.entryTypes === null});
        const types = new Input2({value: peer?.entryTypes?.join(', ') ?? '', placeholder: 'Set, HttpRequest'});
        const insecure = new Switch2({label: 'Accept any TLS certificate (development only)', enable: peer?.tlsInsecure ?? false});
        const keyOut = new Input2({value: '', class: 'ft-mono', placeholder: peer?.hasKeyOut === true ? 'set — leave empty to keep' : 'min. 32 characters'});
        const keyIn = new Input2({value: '', class: 'ft-mono', placeholder: peer?.hasKeyIn === true ? 'set — leave empty to keep' : 'min. 32 characters'});
        const generate = (input: Input2): ButtonDefault2 => {
            const button = new ButtonDefault2({title: 'Generate', icon: 'fa-solid fa-dice', btnClass: ButtonClass2.default});

            button.setOnClickFn((): void => {
                PeerApi.generateKey().then((key: string): void => input.setValue(key), (e: unknown): void => Toast.error(e));
            });

            return button;
        };

        dialog.addGroup('Node id', id, 'Must be the node_id configured on the peer.');
        dialog.addGroup('URL', url, 'Base URL of the peer; it calls back this node on the URL configured there.');
        dialog.addGroup('State', [enabled, insecure]);
        dialog.addGroup('Allowed entry types', [allTypes, types], 'Entry types the peer may run on this node.');
        dialog.addGroup('Key to the peer', [keyOut, generate(keyOut)], 'Signs requests of this node; enter it on the peer as "key from the peer".');
        dialog.addGroup('Key from the peer', [keyIn, generate(keyIn)], 'Verifies requests of the peer; the peer uses it as "key to the peer". Keys are stored encrypted and never shown again.');

        const syncTypes = (all: boolean): void => {
            types.setReadOnly(all);
        };

        allTypes.setChangeFn(syncTypes);
        syncTypes(allTypes.isEnable());

        dialog.setOnSave(async(): Promise<boolean> => {
            const request: PeerSaveRequest = {
                id: id.getValue().trim(),
                url: url.getValue().trim(),
                enabled: enabled.isEnable(),
                tlsInsecure: insecure.isEnable(),
                entryTypes: allTypes.isEnable() ? null : types.getValue().split(',').map((t: string): string => t.trim()).filter((t: string): boolean => t !== '')
            };

            if (request.id === '' || request.url === '') {
                throw new Error('Node id and URL are required.');
            }

            if (keyOut.getValue().trim() !== '') {
                request.keyOut = keyOut.getValue().trim();
            }

            if (keyIn.getValue().trim() !== '') {
                request.keyIn = keyIn.getValue().trim();
            }

            await PeerApi.save(request);
            Toast.success('Peer saved');
            onDone();

            return true;
        });

        dialog.open();
    }

}