<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

try {
    $pdo = getDb();
    $version = $pdo->query('SELECT VERSION()')->fetchColumn();
    echo "DB_OK: {$version}\n";

    $sql = file_get_contents(__DIR__ . '/../database/schema.sql');
    if ($sql === false) {
        throw new RuntimeException('Cannot read database/schema.sql');
    }

    // Strip single-line SQL comments before splitting statements
    $cleaned = preg_replace('/^\s*--.*$/m', '', $sql) ?? $sql;
    $statements = array_filter(
        array_map('trim', preg_split('/;\s*[\r\n]+/', $cleaned) ?: []),
        static fn(string $s): bool => $s !== ''
    );

    foreach ($statements as $stmt) {
        $pdo->exec($stmt);
    }

    // Ensure 10-year composite indexes exist on existing databases (MariaDB)
    $extraIndexes = [
        'CREATE INDEX IF NOT EXISTS idx_trades_kind_date_id ON trades (kind, trade_date DESC, trade_time DESC, id DESC)',
        'CREATE INDEX IF NOT EXISTS idx_trades_kind_inst_date ON trades (kind, instrument, trade_date DESC)',
        'CREATE INDEX IF NOT EXISTS idx_trades_kind_status_date ON trades (kind, status, trade_date DESC)',
    ];
    foreach ($extraIndexes as $idxSql) {
        $pdo->exec($idxSql);
    }

    // Ensure trade_proofs supports storing compressed images directly in DB (MEDIUMBLOB)
    $colCheck = $pdo->query("SHOW COLUMNS FROM trade_proofs LIKE 'file_data'")->fetch();
    if (!$colCheck) {
        $pdo->exec('ALTER TABLE trade_proofs MODIFY COLUMN file_name VARCHAR(120) DEFAULT NULL');
        $pdo->exec('ALTER TABLE trade_proofs ADD COLUMN file_data MEDIUMBLOB DEFAULT NULL AFTER file_name');
        echo "ADDED_COLUMN: trade_proofs.file_data\n";
    }

    // Migrate any legacy disk-stored proofs into MariaDB
    $legacyRows = $pdo->query('SELECT id, file_name FROM trade_proofs WHERE file_data IS NULL AND file_name IS NOT NULL AND file_name != ""')->fetchAll();
    if (!empty($legacyRows)) {
        $baseDir = getStorageProofDir();
        $updBlob = $pdo->prepare('UPDATE trade_proofs SET file_data = ?, size_kb = ? WHERE id = ?');
        $migrated = 0;
        foreach ($legacyRows as $lr) {
            $rel = ltrim(str_replace(['..', '\\'], ['', '/'], (string)$lr['file_name']), '/');
            $full = $baseDir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $rel);
            if (is_file($full)) {
                $bin = file_get_contents($full);
                if ($bin !== false && strlen($bin) > 0) {
                    $sizeKb = max(1, (int)round(strlen($bin) / 1024));
                    $updBlob->execute([$bin, $sizeKb, (int)$lr['id']]);
                    $migrated++;
                }
            }
        }
        echo "MIGRATED_PROOFS_TO_DB: {$migrated}\n";
    }

    // Seed default pairs if empty
    $pairCount = (int)$pdo->query('SELECT COUNT(*) FROM pairs')->fetchColumn();
    if ($pairCount === 0) {
        $defaults = ['XAUUSD', 'EURUSD', 'NAS100', 'GBPUSD', 'USDJPY', 'BTCUSD'];
        $ins = $pdo->prepare('INSERT IGNORE INTO pairs (code, sort_order) VALUES (?, ?)');
        foreach ($defaults as $i => $code) {
            $ins->execute([$code, $i + 1]);
        }
        echo "SEEDED_PAIRS: " . count($defaults) . "\n";
    }

    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    echo "TABLES (" . count($tables) . "): " . implode(', ', $tables) . "\n";
} catch (Throwable $e) {
    fwrite(STDERR, "MIGRATE_ERR: " . $e->getMessage() . "\n");
    exit(1);
}
