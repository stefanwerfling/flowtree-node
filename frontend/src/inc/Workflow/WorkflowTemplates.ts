// New: workflow templates of the "New workflow" dialog (U7 of flowtree docs/ui-roadmap.md)
import type {EdgeDefinition, EntryDefinition, WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../I18n/I18n';
import type {EntryTypeCatalog} from './EntryTypeCatalog';

/**
 * A workflow template.
 */
export type WorkflowTemplate = {
    key: string;
    title: string;
    description: string;
    icon: string;

    /**
     * Entry types the template needs (left out when the node lacks one).
     */
    types: string[];

    /**
     * Entries and edges (positions in grid steps).
     */
    build: () => {entries: EntryDefinition[]; edges: EdgeDefinition[];};
};

/**
 * WorkflowTemplates - starting points for a new workflow. Names and texts are in the language of the user creating
 * it (they become workflow data).
 */
export class WorkflowTemplates {

    /**
     * Grid step of the layout.
     */
    public static readonly STEP_X = 320;
    public static readonly STEP_Y = 160;

    /**
     * Templates the node can build (all their entry types are known).
     * @param {EntryTypeCatalog|null} catalog
     * @returns {WorkflowTemplate[]}
     */
    public static list(catalog: EntryTypeCatalog | null): WorkflowTemplate[] {
        return WorkflowTemplates._all().filter((t: WorkflowTemplate): boolean => catalog === null ?
            t.key === 'blank' :
            t.types.every((type: string): boolean => catalog.get(type) !== undefined));
    }

    /**
     * Definition of a template.
     * @param {WorkflowTemplate} template
     * @param {string} id
     * @param {string} name
     * @param {EntryTypeCatalog|null} catalog handler versions
     * @returns {WorkflowDefinition}
     */
    public static definition(template: WorkflowTemplate, id: string, name: string, catalog: EntryTypeCatalog | null): WorkflowDefinition {
        const {entries, edges} = template.build();

        return {
            format: 2,
            id: id,
            version: 1,
            name: name,
            entries: entries.map((e: EntryDefinition): EntryDefinition => ({...e, typeVersion: catalog?.get(e.type)?.version ?? e.typeVersion})),
            edges: edges
        };
    }

    /**
     * Entry at a grid position.
     * @param {string} id
     * @param {string} type
     * @param {string} name
     * @param {number} col
     * @param {number} row
     * @param {Record<string, unknown>} config
     * @returns {EntryDefinition}
     * @protected
     */
    protected static _entry(id: string, type: string, name: string, col: number, row: number, config: Record<string, unknown> = {}): EntryDefinition {
        return {
            id: id,
            type: type,
            typeVersion: 1,
            name: name,
            config: config,
            ui: {x: 100 + (col * WorkflowTemplates.STEP_X), y: 200 + (row * WorkflowTemplates.STEP_Y)}
        };
    }

    /**
     * Edge.
     * @param {string} from
     * @param {string} port
     * @param {string} to
     * @returns {EdgeDefinition}
     * @protected
     */
    protected static _edge(from: string, port: string, to: string): EdgeDefinition {
        return {from: {entry: from, port: port}, to: {entry: to}};
    }

    /**
     * All templates.
     * @returns {WorkflowTemplate[]}
     * @protected
     */
    protected static _all(): WorkflowTemplate[] {
        const e = WorkflowTemplates._entry;
        const c = WorkflowTemplates._edge;

        return [
            {
                key: 'blank',
                title: I18n.t('Blank'),
                description: I18n.t('Only a start entry.'),
                icon: 'fa-file',
                types: ['Start'],
                build: () => ({entries: [e('start', 'Start', I18n.t('Start'), 0, 0)], edges: []})
            },
            {
                key: 'approval',
                title: I18n.t('Approval'),
                description: I18n.t('A start form, a person approves or rejects, the decision is stored.'),
                icon: 'fa-user-check',
                types: ['Start', 'UserTask', 'Set', 'End'],
                build: () => ({
                    entries: [
                        e('start', 'Start', I18n.t('Request'), 0, 0, {form: {fields: [
                            {key: 'subject', type: 'text', label: I18n.t('Subject'), required: true},
                            {key: 'amount', type: 'number', label: I18n.t('Amount')},
                            {key: 'note', type: 'textarea', label: I18n.t('Note')}
                        ]}}),
                        e('approve', 'UserTask', I18n.t('Approve'), 1, 0, {
                            title: I18n.t('Approve: {{params.subject}}'),
                            assignees: {roles: ['admin']},
                            form: {fields: [{key: 'comment', type: 'textarea', label: I18n.t('Comment')}]},
                            outcomes: [{id: 'yes', label: I18n.t('Approve')}, {id: 'no', label: I18n.t('Reject')}]
                        }),
                        e('approved', 'Set', I18n.t('Approved'), 2, -0.6, {values: {approved: true}}),
                        e('rejected', 'Set', I18n.t('Rejected'), 2, 0.6, {values: {approved: false}}),
                        e('end', 'End', I18n.t('Done'), 3, 0)
                    ],
                    edges: [
                        c('start', 'action', 'approve'),
                        c('approve', 'yes', 'approved'),
                        c('approve', 'no', 'rejected'),
                        c('approved', 'action', 'end'),
                        c('rejected', 'action', 'end')
                    ]
                })
            },
            {
                key: 'list',
                title: I18n.t('Process a list'),
                description: I18n.t('One branch per element of a list, then the results are collected.'),
                icon: 'fa-list-check',
                types: ['Start', 'Split', 'Set', 'Join', 'End'],
                build: () => ({
                    entries: [
                        e('start', 'Start', I18n.t('Start'), 0, 0),
                        e('split', 'Split', I18n.t('Each element'), 1, 0, {field: 'items', as: 'item'}),
                        e('work', 'Set', I18n.t('Handle element'), 2, -0.6, {values: {handled: true}}),
                        e('join', 'Join', I18n.t('Collect'), 3, -0.6, {}),
                        e('end', 'End', I18n.t('Done'), 4, 0)
                    ],
                    edges: [
                        c('start', 'action', 'split'),
                        c('split', 'item', 'work'),
                        c('split', 'empty', 'end'),
                        c('work', 'action', 'join'),
                        c('join', 'action', 'end')
                    ]
                })
            },
            {
                key: 'event',
                title: I18n.t('Wait for an event'),
                description: I18n.t('Waits for an event (e.g. a confirmation); without it in time a person follows up.'),
                icon: 'fa-hourglass-half',
                types: ['Start', 'Wait', 'UserTask', 'End'],
                build: () => ({
                    entries: [
                        e('start', 'Start', I18n.t('Start'), 0, 0),
                        e('wait', 'Wait', I18n.t('Wait for confirmation'), 1, 0, {event: 'confirmed', timeout: 86400}),
                        e('follow', 'UserTask', I18n.t('Follow up'), 2, 0.6, {
                            title: I18n.t('No confirmation yet'),
                            assignees: {roles: ['admin']},
                            outcomes: [{id: 'done', label: I18n.t('Done')}]
                        }),
                        e('end', 'End', I18n.t('Done'), 3, 0)
                    ],
                    edges: [
                        c('start', 'action', 'wait'),
                        c('wait', 'action', 'end'),
                        c('wait', 'timeout', 'follow'),
                        c('follow', 'done', 'end')
                    ]
                })
            }
        ];
    }

}