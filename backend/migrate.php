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
