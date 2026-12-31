import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table workflow_permission: who may start a workflow (start) or follow its processes (read).
 */
export class CreateTableWorkflowPermission1767000000011 implements MigrationInterface {

    public name = 'CreateTableWorkflowPermission1767000000011';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `workflow_permission` (' +
            '  `workflow_id` varchar(128) NOT NULL,' +
            '  `kind` varchar(8) NOT NULL,' +
            '  `value` varchar(128) NOT NULL,' +
            '  `right` varchar(8) NOT NULL,' +
            '  PRIMARY KEY (`workflow_id`, `kind`, `value`, `right`),' +
            '  KEY `idx_workflow_permission_value` (`kind`, `value`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('workflow_permission', true);
    }

}