<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

const SESSION_COOKIE_NAME = 'lembar_session';
const MAX_PROOFS_PER_TRADE = 4;

function sendJson(mixed $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getClientIp(): string {
    return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

function applyCorsHeaders(): void {
    $env = getEnvConfig();
    $allowed = $env['ALLOWED_ORIGIN'] ?? '';
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && ($allowed === '*' || $origin === $allowed)) {
        header("Access-Control-Allow-Origin: {$origin}");
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
}

function isHttpsRequest(): bool {
    $env = getEnvConfig();
    if (($env['COOKIE_SECURE'] ?? '') === '1') {
        return true;
    }
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    $proto = strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    return $proto === 'https';
}

function setSessionCookie(string $rawToken, int $ttlSeconds): void {
    $secure = isHttpsRequest();
    setcookie(SESSION_COOKIE_NAME, $rawToken, [
        'expires' => time() + $ttlSeconds,
        'path' => '/',
        'httponly' => true,
        'secure' => $secure,
        'samesite' => 'Lax',
    ]);
}

function clearSessionCookie(): void {
    $secure = isHttpsRequest();
    setcookie(SESSION_COOKIE_NAME, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'secure' => $secure,
        'samesite' => 'Lax',
    ]);
}

function createSession(PDO $pdo, bool $requireOnReload): string {
    $rawToken = bin2hex(random_bytes(32));
    $hash = hash('sha256', $rawToken);
    $ttl = $requireOnReload ? 86400 : 86400 * 30;
    $ua = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250);
    $ip = getClientIp();

    $stmt = $pdo->prepare(
        'INSERT INTO auth_sessions (token_hash, user_agent, ip_address, last_activity_at, expires_at)
         VALUES (?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? SECOND))'
    );
    $stmt->execute([$hash, $ua, $ip, $ttl]);
    setSessionCookie($rawToken, $ttl);
    return $rawToken;
}

function getValidSession(PDO $pdo): ?array {
    $rawToken = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
    if ($rawToken === '') {
        return null;
    }
    $hash = hash('sha256', $rawToken);
    // Single JOIN query instead of 2 roundtrips (saves ~300ms on remote DB)
    $stmt = $pdo->prepare(
        'SELECT s.id, s.last_activity_at,
                TIMESTAMPDIFF(SECOND, s.last_activity_at, NOW()) AS idle_seconds,
                COALESCE(v.idle_minutes, 15) AS idle_minutes
         FROM auth_sessions s
         LEFT JOIN vault_settings v ON v.id = 1
         WHERE s.token_hash = ? AND s.expires_at > NOW()
         LIMIT 1'
    );
    $stmt->execute([$hash]);
    $session = $stmt->fetch();
    if (!$session) {
        return null;
    }

    $idleMinutes = (int)$session['idle_minutes'];
    $idleSeconds = isset($session['idle_seconds']) ? (int)$session['idle_seconds'] : 0;
    if ($idleMinutes > 0 && $idleSeconds > ($idleMinutes * 60)) {
        $del = $pdo->prepare('DELETE FROM auth_sessions WHERE id = ?');
        $del->execute([$session['id']]);
        clearSessionCookie();
        return null;
    }

    // Throttle last_activity_at writes to at most once every 60s (saves ~300ms per request & reduces DB writes)
    if ($idleSeconds >= 60) {
        $upd = $pdo->prepare('UPDATE auth_sessions SET last_activity_at = NOW() WHERE id = ?');
        $upd->execute([$session['id']]);
    }
    return $session;
}

function requireAuth(PDO $pdo): array {
    $session = getValidSession($pdo);
    if ($session === null) {
        sendJson(['error' => 'Unauthorized'], 401);
    }
    return $session;
}

function nextCode(PDO $pdo, string $table, string $prefix): string {
    $rows = $pdo->query("SELECT code FROM {$table}")->fetchAll(PDO::FETCH_COLUMN);
    $max = 0;
    $re = '/^' . preg_quote($prefix, '/') . '-(\d+)$/';
    foreach ($rows as $code) {
        if (preg_match($re, (string)$code, $m)) {
            $max = max($max, (int)$m[1]);
        }
    }
    return sprintf('%s-%02d', $prefix, $max + 1);
}

function deleteProofFile(string $fileName): void {
    $dir = getStorageProofDir();
    $normalized = ltrim(str_replace(['..', '\\'], ['', '/'], $fileName), '/');
    if ($normalized === '') {
        return;
    }
    $full = $dir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $normalized);
    $realBase = realpath($dir);
    $realFile = realpath($full);
    if ($realBase !== false && $realFile !== false && str_starts_with($realFile, $realBase) && is_file($realFile)) {
        @unlink($realFile);
    }
}

function resolveProofPath(string $fileName): ?string {
    $dir = getStorageProofDir();
    $normalized = ltrim(str_replace(['..', '\\'], ['', '/'], $fileName), '/');
    if ($normalized === '') {
        return null;
    }
    $full = $dir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $normalized);
    $realBase = realpath($dir);
    $realFile = realpath($full);
    if ($realBase === false || $realFile === false || !str_starts_with($realFile, $realBase) || !is_file($realFile)) {
        return null;
    }
    return $realFile;
}

function saveDataUrlProof(string $dataUrl): ?array {
    if (!preg_match('/^data:(image\/(jpeg|png|webp));base64,(.+)$/', $dataUrl, $m)) {
        return null;
    }
    $mime = $m[1];
    $ext = $m[2] === 'jpeg' ? 'jpg' : $m[2];
    $binary = base64_decode($m[3], true);
    if ($binary === false || strlen($binary) === 0 || strlen($binary) > 3 * 1024 * 1024) {
        return null;
    }
    // Shard proof files by YYYY/MM so a single folder never grows to tens of thousands of files
    $subDir = date('Y') . '/' . date('m');
    $baseDir = getStorageProofDir();
    $targetDir = $baseDir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $subDir);
    if (!is_dir($targetDir)) {
        mkdir($targetDir, 0750, true);
    }
    $baseName = bin2hex(random_bytes(16)) . '.' . $ext;
    $relName = $subDir . '/' . $baseName;
    $full = $targetDir . DIRECTORY_SEPARATOR . $baseName;
    if (file_put_contents($full, $binary) === false) {
        return null;
    }
    return [
        'file_name' => $relName,
        'mime_type' => $mime,
        'size_kb' => max(1, (int)round(strlen($binary) / 1024)),
    ];
}

function hydrateTrades(PDO $pdo, array $tradeRows): array {
    if (empty($tradeRows)) {
        return [];
    }
    $ids = array_map(static fn(array $t): int => (int)$t['id'], $tradeRows);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));

    $tpStmt = $pdo->prepare("SELECT trade_id, preset_code FROM trade_presets WHERE trade_id IN ({$placeholders})");
    $tpStmt->execute($ids);
    $presetMap = [];
    foreach ($tpStmt->fetchAll() as $row) {
        $presetMap[(int)$row['trade_id']][] = (string)$row['preset_code'];
    }

    $trcStmt = $pdo->prepare("SELECT trade_id, rule_code, is_met FROM trade_rule_checks WHERE trade_id IN ({$placeholders})");
    $trcStmt->execute($ids);
    $checkMap = [];
    foreach ($trcStmt->fetchAll() as $row) {
        $checkMap[(int)$row['trade_id']][(string)$row['rule_code']] = (bool)$row['is_met'];
    }

    $pfStmt = $pdo->prepare("SELECT * FROM trade_proofs WHERE trade_id IN ({$placeholders}) ORDER BY sort_order ASC, id ASC");
    $pfStmt->execute($ids);
    $proofMap = [];
    foreach ($pfStmt->fetchAll() as $pf) {
        $cid = (string)$pf['client_id'];
        $proofMap[(int)$pf['trade_id']][] = [
            'id' => $cid,
            'dataUrl' => '/api/proofs/' . rawurlencode($cid),
            'caption' => (string)($pf['caption'] ?? 'Bukti transaksi'),
            'sizeKb' => (int)$pf['size_kb'],
        ];
    }

    $trades = [];
    foreach ($tradeRows as $t) {
        $tid = (int)$t['id'];
        $trades[] = [
            'id' => (string)$t['client_id'],
            'kind' => (string)$t['kind'],
            'date' => (string)$t['trade_date'],
            'time' => substr((string)$t['trade_time'], 0, 5),
            'instrument' => (string)$t['instrument'],
            'timeframe' => (string)$t['timeframe'],
            'session' => (string)$t['session'],
            'direction' => (string)$t['direction'],
            'mode' => (string)$t['entry_mode'],
            'entry' => $t['entry_price'] !== null ? (float)$t['entry_price'] : null,
            'sl' => $t['sl_price'] !== null ? (float)$t['sl_price'] : null,
            'tp' => $t['tp_price'] !== null ? (float)$t['tp_price'] : null,
            'risk' => (float)$t['risk_usd'],
            'manualRR' => $t['manual_rr'] !== null ? (float)$t['manual_rr'] : null,
            'manualPnl' => $t['manual_pnl_abs'] !== null ? (float)$t['manual_pnl_abs'] : null,
            'status' => (string)$t['status'],
            'presetIds' => $presetMap[$tid] ?? [],
            'rules' => $checkMap[$tid] ?? (object)[],
            'images' => $proofMap[$tid] ?? [],
            'notes' => (string)($t['notes'] ?? ''),
        ];
    }
    return $trades;
}

function queryTradesPaginated(PDO $pdo, array $query): array {
    $page = max(1, (int)($query['page'] ?? 1));
    $limit = max(1, min(100, (int)($query['limit'] ?? 20)));
    $offset = ($page - 1) * $limit;

    $where = [];
    $params = [];

    $kind = (string)($query['kind'] ?? 'all');
    if ($kind === 'live' || $kind === 'backtest') {
        $where[] = 't.kind = ?';
        $params[] = $kind;
    }

    $month = trim((string)($query['month'] ?? ''));
    if (preg_match('/^\d{4}-\d{2}$/', $month)) {
        $startDate = $month . '-01';
        $endDate = date('Y-m-t', strtotime($startDate));
        $where[] = 't.trade_date BETWEEN ? AND ?';
        $params[] = $startDate;
        $params[] = $endDate;
    }

    $date = trim((string)($query['date'] ?? ''));
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        $where[] = 't.trade_date = ?';
        $params[] = $date;
    }

    $inst = strtoupper(trim((string)($query['instrument'] ?? 'ALL')));
    if ($inst !== '' && $inst !== 'ALL') {
        $where[] = 't.instrument = ?';
        $params[] = $inst;
    }

    $tf = trim((string)($query['timeframe'] ?? 'ALL'));
    if ($tf !== '' && $tf !== 'ALL') {
        $where[] = 't.timeframe = ?';
        $params[] = $tf;
    }

    $session = trim((string)($query['session'] ?? 'ALL'));
    if ($session !== '' && $session !== 'ALL') {
        $where[] = 't.session = ?';
        $params[] = $session;
    }

    $status = trim((string)($query['status'] ?? 'ALL'));
    if ($status === 'Win' || $status === 'Lose') {
        $where[] = 't.status = ?';
        $params[] = $status;
    }

    $proof = trim((string)($query['proof'] ?? 'ALL'));
    if ($proof === 'HAS') {
        $where[] = 'EXISTS (SELECT 1 FROM trade_proofs tp_f WHERE tp_f.trade_id = t.id)';
    } elseif ($proof === 'NONE') {
        $where[] = 'NOT EXISTS (SELECT 1 FROM trade_proofs tp_f WHERE tp_f.trade_id = t.id)';
    }

    $preset = trim((string)($query['preset'] ?? 'ALL'));
    if ($preset === 'NONE') {
        $where[] = 'NOT EXISTS (SELECT 1 FROM trade_presets tpr WHERE tpr.trade_id = t.id)';
    } elseif ($preset !== '' && $preset !== 'ALL') {
        $where[] = 'EXISTS (SELECT 1 FROM trade_presets tpr WHERE tpr.trade_id = t.id AND tpr.preset_code = ?)';
        $params[] = $preset;
    }

    $rule = trim((string)($query['rule'] ?? 'ALL'));
    if ($rule !== '' && $rule !== 'ALL') {
        $where[] = 'EXISTS (SELECT 1 FROM trade_rule_checks trc WHERE trc.trade_id = t.id AND trc.rule_code = ? AND trc.is_met = 1)';
        $params[] = $rule;
    }

    $q = trim((string)($query['q'] ?? ''));
    if ($q !== '') {
        $like = '%' . $q . '%';
        $where[] = '(t.instrument LIKE ? OR t.notes LIKE ? OR t.timeframe LIKE ? OR t.session LIKE ? OR t.trade_date LIKE ?)';
        array_push($params, $like, $like, $like, $like, $like);
    }

    $whereSql = empty($where) ? '' : ('WHERE ' . implode(' AND ', $where));

    $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM trades t {$whereSql}");
    $cntStmt->execute($params);
    $total = (int)$cntStmt->fetchColumn();

    $dataSql = "SELECT t.* FROM trades t {$whereSql} ORDER BY t.trade_date DESC, t.trade_time DESC, t.id DESC LIMIT {$limit} OFFSET {$offset}";
    $dataStmt = $pdo->prepare($dataSql);
    $dataStmt->execute($params);
    $rows = $dataStmt->fetchAll();

    $totalPages = max(1, (int)ceil($total / $limit));

    return [
        'trades' => hydrateTrades($pdo, $rows),
        'pagination' => [
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'totalPages' => $totalPages,
            'hasMore' => $page < $totalPages,
        ],
    ];
}

function buildMetaPayload(PDO $pdo): array {
    $pairs = $pdo->query('SELECT code FROM pairs ORDER BY sort_order ASC, id ASC')->fetchAll(PDO::FETCH_COLUMN);

    $ruleRows = $pdo->query('SELECT * FROM rules ORDER BY sort_order ASC, id ASC')->fetchAll();
    $rules = [];
    $ruleCodesByPreset = [];
    foreach ($ruleRows as $r) {
        $pCode = (string)$r['preset_code'];
        $ruleCodesByPreset[$pCode][] = (string)$r['code'];
        $rules[] = [
            'id' => (string)$r['code'],
            'presetId' => $pCode,
            'name' => (string)$r['name'],
            'type' => (string)$r['rule_type'],
            'param' => $r['param'] !== null ? (string)$r['param'] : null,
            'operator' => $r['operator'] !== null ? (string)$r['operator'] : null,
            'value' => $r['target_value'] !== null ? (string)$r['target_value'] : null,
            'filterActive' => (bool)$r['filter_active'],
        ];
    }

    $presetRows = $pdo->query('SELECT * FROM presets ORDER BY sort_order ASC, id ASC')->fetchAll();
    $presets = [];
    foreach ($presetRows as $p) {
        $pCode = (string)$p['code'];
        $presets[] = [
            'id' => $pCode,
            'name' => (string)$p['name'],
            'description' => (string)($p['description'] ?? ''),
            'ruleIds' => $ruleCodesByPreset[$pCode] ?? [],
        ];
    }

    $counts = ['live' => 0, 'backtest' => 0, 'total' => 0];
    foreach ($pdo->query('SELECT kind, COUNT(*) AS cnt FROM trades GROUP BY kind')->fetchAll() as $row) {
        $k = (string)$row['kind'];
        $c = (int)$row['cnt'];
        if ($k === 'live' || $k === 'backtest') {
            $counts[$k] = $c;
        }
        $counts['total'] += $c;
    }

    return [
        'pairs' => $pairs,
        'presets' => $presets,
        'rules' => $rules,
        'counts' => $counts,
    ];
}

function buildJournalPayload(PDO $pdo): array {
    $pairs = $pdo->query('SELECT code FROM pairs ORDER BY sort_order ASC, id ASC')->fetchAll(PDO::FETCH_COLUMN);

    $ruleRows = $pdo->query('SELECT * FROM rules ORDER BY sort_order ASC, id ASC')->fetchAll();
    $rules = [];
    $ruleCodesByPreset = [];
    foreach ($ruleRows as $r) {
        $pCode = (string)$r['preset_code'];
        $ruleCodesByPreset[$pCode][] = (string)$r['code'];
        $rules[] = [
            'id' => (string)$r['code'],
            'presetId' => $pCode,
            'name' => (string)$r['name'],
            'type' => (string)$r['rule_type'],
            'param' => $r['param'] !== null ? (string)$r['param'] : null,
            'operator' => $r['operator'] !== null ? (string)$r['operator'] : null,
            'value' => $r['target_value'] !== null ? (string)$r['target_value'] : null,
            'filterActive' => (bool)$r['filter_active'],
        ];
    }

    $presetRows = $pdo->query('SELECT * FROM presets ORDER BY sort_order ASC, id ASC')->fetchAll();
    $presets = [];
    foreach ($presetRows as $p) {
        $pCode = (string)$p['code'];
        $presets[] = [
            'id' => $pCode,
            'name' => (string)$p['name'],
            'description' => (string)($p['description'] ?? ''),
            'ruleIds' => $ruleCodesByPreset[$pCode] ?? [],
        ];
    }

    $tradeRows = $pdo->query('SELECT * FROM trades ORDER BY trade_date ASC, trade_time ASC, id ASC')->fetchAll();

    $tpRows = $pdo->query('SELECT trade_id, preset_code FROM trade_presets')->fetchAll();
    $presetMap = [];
    foreach ($tpRows as $row) {
        $presetMap[(int)$row['trade_id']][] = (string)$row['preset_code'];
    }

    $trcRows = $pdo->query('SELECT trade_id, rule_code, is_met FROM trade_rule_checks')->fetchAll();
    $checkMap = [];
    foreach ($trcRows as $row) {
        $checkMap[(int)$row['trade_id']][(string)$row['rule_code']] = (bool)$row['is_met'];
    }

    $proofRows = $pdo->query('SELECT * FROM trade_proofs ORDER BY sort_order ASC, id ASC')->fetchAll();
    $proofMap = [];
    foreach ($proofRows as $pf) {
        $cid = (string)$pf['client_id'];
        $proofMap[(int)$pf['trade_id']][] = [
            'id' => $cid,
            'dataUrl' => '/api/proofs/' . rawurlencode($cid),
            'caption' => (string)($pf['caption'] ?? 'Bukti transaksi'),
            'sizeKb' => (int)$pf['size_kb'],
        ];
    }

    $trades = [];
    foreach ($tradeRows as $t) {
        $tid = (int)$t['id'];
        $trades[] = [
            'id' => (string)$t['client_id'],
            'kind' => (string)$t['kind'],
            'date' => (string)$t['trade_date'],
            'time' => substr((string)$t['trade_time'], 0, 5),
            'instrument' => (string)$t['instrument'],
            'timeframe' => (string)$t['timeframe'],
            'session' => (string)$t['session'],
            'direction' => (string)$t['direction'],
            'mode' => (string)$t['entry_mode'],
            'entry' => $t['entry_price'] !== null ? (float)$t['entry_price'] : null,
            'sl' => $t['sl_price'] !== null ? (float)$t['sl_price'] : null,
            'tp' => $t['tp_price'] !== null ? (float)$t['tp_price'] : null,
            'risk' => (float)$t['risk_usd'],
            'manualRR' => $t['manual_rr'] !== null ? (float)$t['manual_rr'] : null,
            'manualPnl' => $t['manual_pnl_abs'] !== null ? (float)$t['manual_pnl_abs'] : null,
            'status' => (string)$t['status'],
            'presetIds' => $presetMap[$tid] ?? [],
            'rules' => $checkMap[$tid] ?? (object)[],
            'images' => $proofMap[$tid] ?? [],
            'notes' => (string)($t['notes'] ?? ''),
        ];
    }

    return [
        'pairs' => $pairs,
        'presets' => $presets,
        'rules' => $rules,
        'trades' => $trades,
    ];
}

function syncTradeRelations(PDO $pdo, int $tradeId, array $input, bool $isUpdate): array {
    // 1. Bulk sync presets (skip DELETE on fresh INSERT)
    if ($isUpdate) {
        $delTp = $pdo->prepare('DELETE FROM trade_presets WHERE trade_id = ?');
        $delTp->execute([$tradeId]);
    }
    $presetIds = is_array($input['presetIds'] ?? null) ? array_values(array_unique(array_filter($input['presetIds'], 'is_string'))) : [];
    if (!empty($presetIds)) {
        $placeholders = implode(',', array_fill(0, count($presetIds), '(?, ?)'));
        $params = [];
        foreach ($presetIds as $pCode) {
            $params[] = $tradeId;
            $params[] = $pCode;
        }
        $stmt = $pdo->prepare("INSERT IGNORE INTO trade_presets (trade_id, preset_code) VALUES {$placeholders}");
        $stmt->execute($params);
    }

    // 2. Bulk sync rule checks (skip DELETE on fresh INSERT)
    if ($isUpdate) {
        $delTrc = $pdo->prepare('DELETE FROM trade_rule_checks WHERE trade_id = ?');
        $delTrc->execute([$tradeId]);
    }
    $rulesMap = is_array($input['rules'] ?? null) ? $input['rules'] : [];
    $rulePairs = [];
    foreach ($rulesMap as $rCode => $met) {
        if (is_string($rCode) && $rCode !== '') {
            $rulePairs[] = [$rCode, $met ? 1 : 0];
        }
    }
    if (!empty($rulePairs)) {
        $placeholders = implode(',', array_fill(0, count($rulePairs), '(?, ?, ?)'));
        $params = [];
        foreach ($rulePairs as [$rCode, $val]) {
            $params[] = $tradeId;
            $params[] = $rCode;
            $params[] = $val;
        }
        $stmt = $pdo->prepare("INSERT IGNORE INTO trade_rule_checks (trade_id, rule_code, is_met) VALUES {$placeholders}");
        $stmt->execute($params);
    }

    // 3. Sync proof images (returns normalized list with /api/proofs/:id URLs so frontend never needs to refetch bootstrap)
    $incomingImages = is_array($input['images'] ?? null) ? array_slice($input['images'], 0, MAX_PROOFS_PER_TRADE) : [];
    $existingByClient = [];
    $existingRows = [];
    if ($isUpdate) {
        $existingStmt = $pdo->prepare('SELECT id, client_id, file_name, caption, size_kb, sort_order FROM trade_proofs WHERE trade_id = ?');
        $existingStmt->execute([$tradeId]);
        $existingRows = $existingStmt->fetchAll();
        foreach ($existingRows as $row) {
            $existingByClient[(string)$row['client_id']] = $row;
        }
    }

    $keptClientIds = [];
    $toInsert = [];
    $resultImages = [];

    foreach ($incomingImages as $idx => $img) {
        if (!is_array($img)) {
            continue;
        }
        $cid = trim((string)($img['id'] ?? ''));
        if ($cid === '') {
            $cid = 'img-' . bin2hex(random_bytes(8));
        }
        $caption = substr(trim((string)($img['caption'] ?? 'Bukti transaksi')), 0, 120);
        $dataUrl = (string)($img['dataUrl'] ?? '');

        if (isset($existingByClient[$cid])) {
            $ex = $existingByClient[$cid];
            if ((string)$ex['caption'] !== $caption || (int)$ex['sort_order'] !== $idx) {
                $updPf = $pdo->prepare('UPDATE trade_proofs SET caption = ?, sort_order = ? WHERE trade_id = ? AND client_id = ?');
                $updPf->execute([$caption, $idx, $tradeId, $cid]);
            }
            $keptClientIds[$cid] = true;
            $resultImages[] = [
                'id' => $cid,
                'dataUrl' => '/api/proofs/' . rawurlencode($cid),
                'caption' => $caption,
                'sizeKb' => (int)$ex['size_kb'],
            ];
            continue;
        }

        if (str_starts_with($dataUrl, 'data:image/')) {
            $saved = saveDataUrlProof($dataUrl);
            if ($saved !== null) {
                $toInsert[] = [
                    $cid,
                    $tradeId,
                    $saved['file_name'],
                    $saved['mime_type'],
                    $caption,
                    $saved['size_kb'],
                    $idx,
                ];
                $keptClientIds[$cid] = true;
                $resultImages[] = [
                    'id' => $cid,
                    'dataUrl' => '/api/proofs/' . rawurlencode($cid),
                    'caption' => $caption,
                    'sizeKb' => (int)$saved['size_kb'],
                ];
            }
        }
    }

    if (!empty($toInsert)) {
        $placeholders = implode(',', array_fill(0, count($toInsert), '(?, ?, ?, ?, ?, ?, ?)'));
        $params = [];
        foreach ($toInsert as $row) {
            foreach ($row as $v) {
                $params[] = $v;
            }
        }
        $insPf = $pdo->prepare(
            "INSERT INTO trade_proofs (client_id, trade_id, file_name, mime_type, caption, size_kb, sort_order) VALUES {$placeholders}"
        );
        $insPf->execute($params);
    }

    if ($isUpdate && !empty($existingRows)) {
        $delIds = [];
        foreach ($existingRows as $row) {
            if (!isset($keptClientIds[(string)$row['client_id']])) {
                deleteProofFile((string)$row['file_name']);
                $delIds[] = (int)$row['id'];
            }
        }
        if (!empty($delIds)) {
            $delPh = implode(',', array_fill(0, count($delIds), '?'));
            $delPf = $pdo->prepare("DELETE FROM trade_proofs WHERE id IN ({$delPh})");
            $delPf->execute($delIds);
        }
    }

    return $resultImages;
}
