import type {EntryDefinition} from '@stefanwerfling/flowtree/schemas';

/**
 * Entry data kept in the meta slot of a jsNGraph node: everything of the flowtree entry except id
 * (= node id), name (= node label) and the position (= node x/y). jsNGraph copies meta along on
 * copy/paste/duplicate and undo, so the entry survives every editor gesture.
 */
export type EntryNodeData = Omit<EntryDefinition, 'id' | 'name'>;

/**
 * Meta of a node.
 */
export type EntryNodeMeta = {
    entry: EntryNodeData;
};

/**
 * Port lists of an entry.
 */
export type EntryPorts = {
    inputs: {name: string; label?: string;}[];
    outputs: {name: string; label?: string;}[];
};