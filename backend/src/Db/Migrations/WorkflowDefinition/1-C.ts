import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table workflow_definition.
 */
export class CreateTableWorkflowDefinition1767000000002 implements MigrationInterface {

    public name = 'CreateTableWorkflowDefinition1767000000002';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `workflow_definition` (' +
            '  `id` int NOT NULL AUTO_INCREMENT,' +
            '  `workflow_id` varchar(128) NOT NULL,' +
            '  `version` int NOT NULL,' +
            '  `name` varchar(255) NOT NULL,' +
            '  `tenant` varchar(128) NULL,' +
            '  `hash` varchar(64) NOT NULL,' +
            '  `definition` longtext NOT NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `created_by` varchar(128) NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  UNIQUE KEY `uniq_workflow_version` (`workflow_id`, `version`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('workflow_definition', true);
    }

}