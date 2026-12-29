import type {WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import type {WorkflowEditor} from 'jsngraph/workflow';
import type {EntryPorts} from './EntryNodeMeta';
import type {EntryTypeCatalog} from './EntryTypeCatalog';
import {GraphMapper, type MappedGraph} from './GraphMapper';

/**
 * Loads a definition into a jsNGraph editor: asks the ports of every entry for its config (parallel,
 * cached in the catalog), maps the definition, registers the per entry node types, sets the document.
 */
export class GraphLoader {

    /**
     * Map a definition (ports from workflow/ports).
     * @param {WorkflowDefinition} definition
     * @param {EntryTypeCatalog} catalog
     * @returns {Promise<MappedGraph>}
     */
    public static async map(definition: WorkflowDefinition, catalog: EntryTypeCatalog): Promise<MappedGraph> {
        const ports = new Map<string, EntryPorts>();

        await Promise.all(definition.entries.map(async(entry): Promise<void> => {
            if (catalog.get(entry.type) === undefined) {
                return;
            }

            const result = await catalog.portsFor(GraphMapper.nodeData(entry));
            ports.set(entry.id, {inputs: result.inputs, outputs: result.outputs});
        }));

        return GraphMapper.toDocument(definition, catalog, ports);
    }

    /**
     * Load a definition into the editor.
     * @param {WorkflowEditor} editor
     * @param {WorkflowDefinition} definition
     * @param {EntryTypeCatalog} catalog
     * @param {boolean} tidyUpMissing tidy up when entries have no position
     * @returns {Promise<MappedGraph>}
     */
    public static async load(editor: WorkflowEditor, definition: WorkflowDefinition, catalog: EntryTypeCatalog, tidyUpMissing: boolean = true): Promise<MappedGraph> {
        const graph = await GraphLoader.map(definition, catalog);

        for (const type of graph.types) {
            editor.registerType(type);
        }

        editor.setDocument(graph.document);

        if (tidyUpMissing && graph.missingLayout && graph.document.nodes.length > 0) {
            // jsNGraph ignores tidyUp() in read-only mode (viewers, old versions, process detail; the editor page
            // also loads read-only first) — lift it for the layout only
            const readOnly = editor.readOnly;

            if (readOnly) {
                editor.setReadOnly(false);
            }

            editor.tidyUp({animate: false});

            // the arranged positions become the loaded state: no undo step for the layout, fitted again
            editor.setDocument(editor.getDocument());

            if (readOnly) {
                editor.setReadOnly(true);
            }
        }

        return graph;
    }

}