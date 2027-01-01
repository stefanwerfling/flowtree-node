import {CreateTableDbSetupState0000000000001, DBLoader, DbSetupState} from '@stefanwerfling/figtree';
import {CounterEntity} from './Entities/CounterEntity.js';
import {CredentialEntity} from './Entities/CredentialEntity.js';
import {NotificationEntity} from './Entities/NotificationEntity.js';
import {PeerEntity} from './Entities/PeerEntity.js';
import {PluginEntity} from './Entities/PluginEntity.js';
import {ProcessEntity} from './Entities/ProcessEntity.js';
import {ProcessTokenEntity} from './Entities/ProcessTokenEntity.js';
import {TaskCandidateEntity} from './Entities/TaskCandidateEntity.js';
import {TaskEntity} from './Entities/TaskEntity.js';
import {UserEntity} from './Entities/UserEntity.js';
import {UserGroupEntity} from './Entities/UserGroupEntity.js';
import {UserGroupMemberEntity} from './Entities/UserGroupMemberEntity.js';
import {WorkflowDefinitionEntity} from './Entities/WorkflowDefinitionEntity.js';
import {WorkflowPermissionEntity} from './Entities/WorkflowPermissionEntity.js';
import {
    AlterTablePluginIsolated1767000000008,
    AlterTableProcessStartedBy1767000000012,
    AlterTableProcessSummary1767000000013,
    CreateTableCounter1767000000014,
    CreateTableNotification1767000000015,
    CreateTableCredential1767000000005,
    CreateTablePeer1767000000006,
    CreateTablePlugin1767000000007,
    CreateTableProcess1767000000003,
    CreateTableProcessToken1767000000004,
    CreateTableTask1767000000010,
    CreateTableUser1767000000001,
    CreateTableUserGroup1767000000009,
    CreateTableWorkflowDefinition1767000000002,
    CreateTableWorkflowPermission1767000000011
} from './Migrations/index.js';

/**
 * Entity / migration class.
 */
 
type EntityClass = new (...args: any[]) => any;

/**
 * Entities and migrations of flowtree-node.
 */
export class FlowtreeNodeDBLoader extends DBLoader {

    public static override async loadEntities(): Promise<EntityClass[]> {
        return [DbSetupState, UserEntity, WorkflowDefinitionEntity, ProcessEntity, ProcessTokenEntity, CredentialEntity, PeerEntity, PluginEntity,
            UserGroupEntity, UserGroupMemberEntity, TaskEntity, TaskCandidateEntity,
            WorkflowPermissionEntity, CounterEntity, NotificationEntity];
    }

    public static override loadMigrations(): EntityClass[] {
        return [
            CreateTableDbSetupState0000000000001,
            CreateTableUser1767000000001,
            CreateTableWorkflowDefinition1767000000002,
            CreateTableProcess1767000000003,
            CreateTableProcessToken1767000000004,
            CreateTableCredential1767000000005,
            CreateTablePeer1767000000006,
            CreateTablePlugin1767000000007,
            AlterTablePluginIsolated1767000000008,
            CreateTableUserGroup1767000000009,
            CreateTableTask1767000000010,
            CreateTableWorkflowPermission1767000000011,
            AlterTableProcessStartedBy1767000000012,
            AlterTableProcessSummary1767000000013,
            CreateTableCounter1767000000014,
            CreateTableNotification1767000000015
        ];
    }

}