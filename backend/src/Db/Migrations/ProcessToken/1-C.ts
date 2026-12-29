import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table process_token.
 */
export class CreateTableProcessToken1767000000004 implements MigrationInterface {

    public name = 'CreateTableProcessToken1767000000004';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `process_token` (' +
            '  `id` int NOT NULL AUTO_INCREMENT,' +
            '  `process_id` varchar(64) NOT NULL,' +
            '  `token_id` varchar(64) NOT NULL,' +
            '  `entry` varchar(128) NOT NULL,' +
            '  `status` varchar(16) NOT NULL,' +
            '  `reason` varchar(32) NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  KEY `idx_process_token_process` (`process_id`),' +
            '  KEY `idx_process_token_entry` (`entry`),' +
            '  KEY `idx_process_token_reason` (`reason`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('process_token', true);
    }

}