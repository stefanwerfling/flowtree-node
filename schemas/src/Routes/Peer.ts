import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaPeerState = Vts.object({
    seen: Vts.number({description: 'Unix ms of the last hello / heartbeat'}),
    online: Vts.boolean({description: 'Seen within the stale time'}),
    version: Vts.string({description: 'Software version of the peer'}),
    load: Vts.number({description: 'Load 0..1'}),
    draining: Vts.boolean({description: 'Accepts no new steps'}),
    handlers: Vts.object2(Vts.string(), Vts.array(Vts.number()), {description: 'Entry type -> handler versions'}),
    credentials: Vts.array(Vts.string(), {description: 'Credential ids the peer holds (no values)'}),
    labels: Vts.object2(Vts.string(), Vts.string(), {description: 'Labels of the peer'})
}, {description: 'Announced state of a peer'});

export type PeerState = ExtractSchemaResultType<typeof SchemaPeerState>;

export const SchemaPeerEntry = Vts.object({
    id: Vts.string({description: 'Node id of the peer'}),
    url: Vts.string({description: 'Base URL of the peer, e.g. https://node-2:3000'}),
    enabled: Vts.boolean({description: 'Calls in both directions allowed'}),
    entryTypes: Vts.or([Vts.array(Vts.string()), Vts.null()], {description: 'Entry types the peer may run here, all with null'}),
    tlsInsecure: Vts.boolean({description: 'Accept any TLS certificate of the peer (development only)'}),
    hasKeyIn: Vts.boolean({description: 'Key for requests of the peer is set'}),
    hasKeyOut: Vts.boolean({description: 'Key for requests to the peer is set'}),
    state: Vts.or([SchemaPeerState, Vts.null()], {description: 'Announced state, null before the first hello'}),
    created: Vts.number({description: 'Unix ms'}),
    updated: Vts.number({description: 'Unix ms'})
}, {description: 'Federation peer (keys are never returned)'});

export type PeerEntry = ExtractSchemaResultType<typeof SchemaPeerEntry>;

export const SchemaPeerListResponse = SchemaDefaultReturn.extend({
    self: Vts.string({description: 'Node id of this node'}),
    list: Vts.array(SchemaPeerEntry)
}, {description: 'Federation peers'});

export type PeerListResponse = ExtractSchemaResultType<typeof SchemaPeerListResponse>;

export const SchemaPeerSaveRequest = Vts.object({
    id: Vts.string({description: 'Node id of the peer'}),
    url: Vts.string({description: 'Base URL of the peer'}),
    enabled: Vts.boolean({description: 'Calls allowed'}),
    entryTypes: Vts.or([Vts.array(Vts.string()), Vts.null()], {description: 'Entry types the peer may run here, all with null'}),
    tlsInsecure: Vts.boolean({description: 'Accept any TLS certificate (development only)'}),
    keyIn: Vts.optional(Vts.string({description: 'New key for requests of the peer (write only, min. 32 characters)'})),
    keyOut: Vts.optional(Vts.string({description: 'New key for requests to the peer (write only, min. 32 characters)'}))
}, {description: 'Create or update a peer (keys are write only, kept without)'});

export type PeerSaveRequest = ExtractSchemaResultType<typeof SchemaPeerSaveRequest>;

export const SchemaPeerKeyResponse = SchemaDefaultReturn.extend({
    key: Vts.string({description: 'Random key (shown once, configure it on both nodes)'})
}, {description: 'Generated key'});

export type PeerKeyResponse = ExtractSchemaResultType<typeof SchemaPeerKeyResponse>;