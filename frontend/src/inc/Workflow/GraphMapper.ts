import type {EdgeDefinition, EntryDefinition, WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import type {
    WorkflowConnection,
    WorkflowDocument,
    WorkflowGroup,
    WorkflowNodeData,
    WorkflowNodeType,
    WorkflowNote
} from 'jsngraph/workflow';
import {I18n} from '../I18n/I18n';
import {JsonText} from '../Utils/JsonText';
import type {EntryNodeData, EntryNodeMeta, EntryPorts} from './EntryNodeMeta';
import {EntryTypeCatalog} from './EntryTypeCatalog';
import {RuleText} from './RuleText';

/**
 * Editor data stored in the definition meta (sticky notes and groups of jsNGraph).
 */
export type EditorMeta = {
    notes?: WorkflowNote[];
    groups?: WorkflowGroup[];
};

/**
 * Graph of a definition.
 */
export type MappedGraph = {
    document: WorkflowDocument;

    /**
     * Node types to register: per entry types (own ports) and types of unavailable entry types.
     */
    types: WorkflowNodeType[];

    /**
     * Edges to entries of other workflows (edge.target): not drawn, kept on save.
     */
    external: EdgeDefinition[];

    /**
     * Some entries had no position (the caller should tidy up).
     */
    missingLayout: boolean;
};

/**
 * Definition built from the graph.
 */
export type MappedDefinition = {
    definition: WorkflowDefinition;

    /**
     * Connection id of definition.edges[i] (null: external edge) — maps compiler paths "edges[i]" back.
     */
    edgeConnections: (string | null)[];
};

/**
 * Maps a flowtree workflow definition (format 2) to a jsNGraph document and back.
 *
 * - entry -> node: id = entry id, label = entry name, x/y = entry.ui.x/y, the rest of the entry in node.meta.entry
 * - edge -> connection: from {entry, port} -> {node, port}; to.port (default "in") -> port; id "e<index>"
 * - ports per node: the node type is the entry type; when the ports of the entry config differ from the
 *   defaults (e.g. Switch cases) a node type "<type>#<entry id>" with those ports is registered
 * - notes / groups of the editor -> definition.meta.editor
 */
export class GraphMapper {

    /**
     * Meta key of the editor data.
     */
    public static readonly META_KEY = 'editor';

    /**
     * Default input port of an edge target.
     */
    public static readonly IN = 'in';

    /**
     * Entry data of a node.
     * @param {WorkflowNodeData} node
     * @returns {EntryNodeData|null}
     */
    public static entryOf(node: WorkflowNodeData): EntryNodeData | null {
        const meta = node.meta as Partial<EntryNodeMeta> | undefined;

        if (meta === undefined || meta.entry === undefined || typeof meta.entry.type !== 'string') {
            return null;
        }

        return meta.entry;
    }

    /**
     * Subtitle of a node: the entry type, for some types with the key config (Jump / Anchor name, child workflow,
     * outcome, max tries, global keys, rules of Condition / Switch / Filter, trigger filters), so jumps, outcomes and
     * decisions can be read off the graph.
     * @param {string} type
     * @param {unknown} config
     * @returns {string}
     */
    public static sublabel(type: string, config: unknown): string {
        const c = config !== null && typeof config === 'object' ? config as Record<string, unknown> : {};
        const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
        let detail = '';

        switch (type) {
            case 'Jump':
                detail = text(c.anchor) === '' ? '' : `→ ${text(c.anchor)}`;
                break;

            case 'Anchor':
                detail = text(c.name) === '' ? '' : `⚓ ${text(c.name)}`;
                break;

            case 'SubWorkflow':
                detail = text(c.workflow);
                break;

            case 'End':
                detail = text(c.outcome);
                break;

            case 'MaxTry':
                detail = typeof c.max === 'number' ? `× ${c.max}` : '';
                break;

            case 'Condition':
                detail = RuleText.short(c);
                break;

            case 'Filter': {
                const rules = RuleText.short({match: c.match, rules: c.rules});

                detail = rules === '' ? text(c.field) : `${text(c.field)}: ${rules}`;
                break;
            }

            case 'Switch':
                detail = RuleText.switchText(c);
                break;

            case 'Schedule':
            case 'ErrorTrigger':
            case 'Webhook': {
                const filter = RuleText.short(c.filter);

                detail = filter === '' ? '' : I18n.t('only if %s', filter);
                break;
            }

            case 'GlobalData': {
                const keys = c.values !== null && typeof c.values === 'object' ? Object.keys(c.values) : [];

                detail = keys.length === 0 ? '' : `${text(c.mode)} ${keys.join(', ')}`.trim();
                break;
            }
        }

        return detail === '' ? type : `${type} ${type === 'Jump' || type === 'Anchor' || type === 'MaxTry' ? '' : '· '}${detail}`;
    }

    /**
     * Entry data from an entry definition.
     * @param {EntryDefinition} entry
     * @returns {EntryNodeData}
     */
    public static nodeData(entry: EntryDefinition): EntryNodeData {
        const data: EntryNodeData = {
            type: entry.type,
            typeVersion: entry.typeVersion,
            config: structuredClone(entry.config)
        };

        if (entry.credentials !== undefined) {
            data.credentials = structuredClone(entry.credentials);
        }

        if (entry.settings !== undefined) {
            data.settings = structuredClone(entry.settings);
        }

        if (entry.ui !== undefined) {
            data.ui = structuredClone(entry.ui);
        }

        if (entry.meta !== undefined) {
            data.meta = structuredClone(entry.meta);
        }

        return data;
    }

    /**
     * Port names an entry needs to draw its edges: the ports of its config plus every port an edge uses
     * (matched case-insensitively — flowtree port names are case-insensitive).
     * @param {EntryPorts} ports
     * @param {string[]} usedIn
     * @param {string[]} usedOut
     * @returns {EntryPorts}
     */
    public static withUsedPorts(ports: EntryPorts, usedIn: string[], usedOut: string[]): EntryPorts {
        const add = (list: {name: string; label?: string;}[], used: string[]): {name: string; label?: string;}[] => {
            const result = [...list];

            for (const name of used) {
                if (!result.some((p): boolean => p.name.toLowerCase() === name.toLowerCase())) {
                    result.push({name: name, label: `${name} (?)`});
                }
            }

            return result;
        };

        return {inputs: add(ports.inputs, usedIn), outputs: add(ports.outputs, usedOut)};
    }

    /**
     * Port id of a node for an edge port name (case-insensitive match).
     * @param {{name: string}[]} list
     * @param {string} name
     * @returns {string}
     */
    public static portId(list: {name: string;}[], name: string): string {
        return list.find((p): boolean => p.name.toLowerCase() === name.toLowerCase())?.name ?? name;
    }

    /**
     * Definition -> document.
     * @param {WorkflowDefinition} definition
     * @param {EntryTypeCatalog} catalog
     * @param {Map<string, EntryPorts>} configPorts ports of each entry for its config (workflow/ports)
     * @returns {MappedGraph}
     */
    public static toDocument(definition: WorkflowDefinition, catalog: EntryTypeCatalog, configPorts: Map<string, EntryPorts>): MappedGraph {
        const usedIn = new Map<string, string[]>();
        const usedOut = new Map<string, string[]>();
        const external: EdgeDefinition[] = [];
        const push = (map: Map<string, string[]>, key: string, port: string): void => {
            const list = map.get(key) ?? [];
            list.push(port);
            map.set(key, list);
        };

        for (const edge of definition.edges) {
            push(usedOut, edge.from.entry, edge.from.port);

            if (edge.to !== undefined) {
                push(usedIn, edge.to.entry, edge.to.port ?? GraphMapper.IN);
            }
        }

        const types: WorkflowNodeType[] = [];
        const nodes: WorkflowNodeData[] = [];
        const finalPorts = new Map<string, EntryPorts>();
        let missingLayout = false;

        for (const entry of definition.entries) {
            const base = configPorts.get(entry.id) ?? catalog.defaultPorts(entry.type);
            const ports = GraphMapper.withUsedPorts(base, usedIn.get(entry.id) ?? [], usedOut.get(entry.id) ?? []);
            const known = catalog.get(entry.type) !== undefined;
            const own = !known || !EntryTypeCatalog.samePorts(ports, catalog.defaultPorts(entry.type));
            const typeName = EntryTypeCatalog.nodeTypeName(entry.type, entry.id, own);

            finalPorts.set(entry.id, ports);

            if (own) {
                types.push(catalog.nodeType(typeName, entry.type, ports));
            }

            if (entry.ui?.x === undefined || entry.ui.y === undefined) {
                missingLayout = true;
            }

            const meta: EntryNodeMeta = {entry: GraphMapper.nodeData(entry)};
            const node: WorkflowNodeData = {
                id: entry.id,
                type: typeName,
                x: entry.ui?.x ?? 0,
                y: entry.ui?.y ?? 0,
                sublabel: GraphMapper.sublabel(entry.type, entry.config),
                meta: meta
            };

            if (entry.name !== undefined && entry.name !== '') {
                node.label = entry.name;
            }

            if (entry.ui?.note !== undefined && entry.ui.note !== '') {
                node.note = entry.ui.note;
            }

            nodes.push(node);
        }

        const connections: WorkflowConnection[] = [];

        definition.edges.forEach((edge: EdgeDefinition, index: number): void => {
            if (edge.to === undefined) {
                external.push(structuredClone(edge));
                return;
            }

            const fromPorts = finalPorts.get(edge.from.entry);
            const toPorts = finalPorts.get(edge.to.entry);

            connections.push({
                id: `e${index}`,
                from: {
                    node: edge.from.entry,
                    port: fromPorts === undefined ? edge.from.port : GraphMapper.portId(fromPorts.outputs, edge.from.port)
                },
                to: {
                    node: edge.to.entry,
                    port: toPorts === undefined ? edge.to.port ?? GraphMapper.IN : GraphMapper.portId(toPorts.inputs, edge.to.port ?? GraphMapper.IN)
                }
            });
        });

        const document: WorkflowDocument = {nodes: nodes, connections: connections};
        const editor = definition.meta?.[GraphMapper.META_KEY];

        if (JsonText.isObject(editor)) {
            const editorMeta = editor as EditorMeta;

            if (Array.isArray(editorMeta.notes) && editorMeta.notes.length > 0) {
                document.notes = structuredClone(editorMeta.notes);
            }

            if (Array.isArray(editorMeta.groups) && editorMeta.groups.length > 0) {
                document.groups = structuredClone(editorMeta.groups);
            }
        }

        return {document: document, types: types, external: external, missingLayout: missingLayout};
    }

    /**
     * Document -> definition (format, id, name, settings … from base; version is set by the server).
     * @param {WorkflowDocument} document
     * @param {WorkflowDefinition} base
     * @param {EdgeDefinition[]} external edges to other workflows (kept while their source entry exists)
     * @returns {MappedDefinition}
     */
    public static toDefinition(document: WorkflowDocument, base: WorkflowDefinition, external: EdgeDefinition[]): MappedDefinition {
        const entries: EntryDefinition[] = [];
        const ids = new Set<string>();

        for (const node of document.nodes) {
            const data = GraphMapper.entryOf(node);

            if (data === null) {
                continue;
            }

            const entry: EntryDefinition = {
                id: node.id,
                type: data.type,
                typeVersion: data.typeVersion,
                config: structuredClone(data.config)
            };

            if (node.label !== undefined && node.label !== '') {
                entry.name = node.label;
            }

            if (data.credentials !== undefined && Object.keys(data.credentials).length > 0) {
                entry.credentials = structuredClone(data.credentials);
            }

            if (data.settings !== undefined && Object.keys(data.settings).length > 0) {
                entry.settings = structuredClone(data.settings);
            }

            entry.ui = {...structuredClone(data.ui ?? {}), x: Math.round(node.x), y: Math.round(node.y)};

            if (data.meta !== undefined && Object.keys(data.meta).length > 0) {
                entry.meta = structuredClone(data.meta);
            }

            entries.push(entry);
            ids.add(node.id);
        }

        const edges: EdgeDefinition[] = [];
        const edgeConnections: (string | null)[] = [];

        for (const conn of document.connections) {
            if (!ids.has(conn.from.node) || !ids.has(conn.to.node)) {
                continue;
            }

            const edge: EdgeDefinition = {
                from: {entry: conn.from.node, port: conn.from.port},
                to: {entry: conn.to.node}
            };

            if (conn.to.port !== GraphMapper.IN && edge.to !== undefined) {
                edge.to.port = conn.to.port;
            }

            edges.push(edge);
            edgeConnections.push(conn.id);
        }

        for (const edge of external) {
            if (ids.has(edge.from.entry)) {
                edges.push(structuredClone(edge));
                edgeConnections.push(null);
            }
        }

        const definition: WorkflowDefinition = {
            ...structuredClone(base),
            entries: entries,
            edges: edges
        };

        const meta: Record<string, unknown> = {...structuredClone(base.meta ?? {})};
        const editor: EditorMeta = {};

        if (document.notes !== undefined && document.notes.length > 0) {
            editor.notes = structuredClone(document.notes);
        }

        if (document.groups !== undefined && document.groups.length > 0) {
            editor.groups = structuredClone(document.groups);
        }

        if (Object.keys(editor).length > 0) {
            meta[GraphMapper.META_KEY] = editor;
        } else {
            delete meta[GraphMapper.META_KEY];
        }

        if (Object.keys(meta).length > 0) {
            definition.meta = meta;
        } else {
            delete definition.meta;
        }

        return {definition: definition, edgeConnections: edgeConnections};
    }

}