import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table peer (federation).
 */
export class CreateTablePeer1767000000006 implements MigrationInterface {

    public name = 'CreateTablePeer1767000000006';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `peer` (' +
            '  `id` varchar(128) NOT NULL,' +
            '  `url` varchar(512) NOT NULL,' +
            '  `enabled` tinyint(1) NOT NULL,' +
            '  `entry_types` text NULL,' +
            '  `tls_insecure` tinyint(1) NOT NULL,' +
            '  `key_in_enc` text NULL,' +
            '  `key_out_enc` text NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  PRIMARY KEY (`id`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('peer', true);
    }

}