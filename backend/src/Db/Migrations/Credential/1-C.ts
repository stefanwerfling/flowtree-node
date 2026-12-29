import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table credential.
 */
export class CreateTableCredential1767000000005 implements MigrationInterface {

    public name = 'CreateTableCredential1767000000005';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `credential` (' +
            '  `id` varchar(128) NOT NULL,' +
            '  `type` varchar(64) NOT NULL,' +
            '  `name` varchar(255) NOT NULL,' +
            '  `tenants` text NULL,' +
            '  `value_enc` text NOT NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  PRIMARY KEY (`id`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('credential', true);
    }

}