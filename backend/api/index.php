<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers.php';

applyCorsHeaders();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = preg_replace('#^.*/api#', '', $uriPath) ?: '/';
$path = '/' . ltrim($path, '/');
if ($path !== '/') {
    $path = rtrim($path, '/');
}

try {
    $pdo = getDb();

    // ------------------------------------------------------------------
    // HEALTH CHECK
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/health') {
        $ver = $pdo->query('SELECT VERSION()')->fetchColumn();
        sendJson(['ok' => true, 'db' => $ver]);
    }

    // ------------------------------------------------------------------
    // AUTH ENDPOINTS
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/auth/status') {
        $vault = $pdo->query('SELECT password_hint, idle_minutes, require_on_reload FROM vault_settings WHERE id = 1')->fetch();
        $session = $vault ? getValidSession($pdo) : null;
        sendJson([
            'initialized' => (bool)$vault,
            'unlocked' => $session !== null,
            'hint' => $vault ? (string)($vault['password_hint'] ?? '') : '',
            'idleMinutes' => $vault ? (int)$vault['idle_minutes'] : 15,
            'requireOnReload' => $vault ? (bool)$vault['require_on_reload'] : true,
        ]);
    }

    if ($method === 'POST' && $path === '/auth/setup') {
        $exists = $pdo->query('SELECT id FROM vault_settings WHERE id = 1')->fetch();
        if ($exists) {
            sendJson(['error' => 'Vault already initialized'], 409);
        }
        $body = readJsonBody();
        $pw = (string)($body['password'] ?? '');
        $hint = substr(trim((string)($body['hint'] ?? '')), 0, 160);
        if (strlen($pw) < 4) {
            sendJson(['error' => 'Kata sandi minimal 4 karakter'], 422);
        }
        $hash = password_hash($pw, PASSWORD_BCRYPT);
        $stmt = $pdo->prepare(
            'INSERT INTO vault_settings (id, password_hash, password_hint, idle_minutes, require_on_reload) VALUES (1, ?, ?, 15, 1)'
        );
        $stmt->execute([$hash, $hint !== '' ? $hint : null]);
        createSession($pdo, true);
        sendJson(['ok' => true, 'hint' => $hint, 'idleMinutes' => 15, 'requireOnReload' => true], 201);
    }

    if ($method === 'POST' && $path === '/auth/login') {
        $ip = getClientIp();
        $pdo->exec('DELETE FROM login_attempts WHERE attempted_at < (NOW() - INTERVAL 5 MINUTE)');
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip_address = ?');
        $cntStmt->execute([$ip]);
        if ((int)$cntStmt->fetchColumn() >= 5) {
            sendJson(['error' => 'Terlalu banyak percobaan gagal, coba lagi 5 menit'], 429);
        }

        $vault = $pdo->query('SELECT * FROM vault_settings WHERE id = 1')->fetch();
        if (!$vault) {
            sendJson(['error' => 'Brankas belum disiapkan'], 404);
        }
        $body = readJsonBody();
        $pw = (string)($body['password'] ?? '');
        if (!password_verify($pw, (string)$vault['password_hash'])) {
            $ins = $pdo->prepare('INSERT INTO login_attempts (ip_address) VALUES (?)');
            $ins->execute([$ip]);
            sendJson(['error' => 'Kata sandi salah, coba lagi'], 401);
        }
        $clr = $pdo->prepare('DELETE FROM login_attempts WHERE ip_address = ?');
        $clr->execute([$ip]);
        // Garbage-collect expired sessions so auth_sessions stays tiny over 10+ years
        $pdo->exec('DELETE FROM auth_sessions WHERE expires_at <= NOW()');
        createSession($pdo, (bool)$vault['require_on_reload']);
        sendJson([
            'ok' => true,
            'hint' => (string)($vault['password_hint'] ?? ''),
            'idleMinutes' => (int)$vault['idle_minutes'],
            'requireOnReload' => (bool)$vault['require_on_reload'],
        ]);
    }

    if ($method === 'POST' && $path === '/auth/logout') {
        $rawToken = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
        if ($rawToken !== '') {
            $del = $pdo->prepare('DELETE FROM auth_sessions WHERE token_hash = ?');
            $del->execute([hash('sha256', $rawToken)]);
        }
        clearSessionCookie();
        sendJson(['ok' => true]);
    }

    if ($method === 'PUT' && $path === '/auth/password') {
        requireAuth($pdo);
        $vault = $pdo->query('SELECT * FROM vault_settings WHERE id = 1')->fetch();
        $body = readJsonBody();
        $oldPw = (string)($body['oldPassword'] ?? '');
        $newPw = (string)($body['newPassword'] ?? '');
        $hint = substr(trim((string)($body['hint'] ?? '')), 0, 160);
        if (!$vault || !password_verify($oldPw, (string)$vault['password_hash'])) {
            sendJson(['error' => 'Kata sandi lama tidak cocok'], 401);
        }
        if (strlen($newPw) < 4) {
            sendJson(['error' => 'Kata sandi baru minimal 4 karakter'], 422);
        }
        $upd = $pdo->prepare('UPDATE vault_settings SET password_hash = ?, password_hint = ? WHERE id = 1');
        $upd->execute([password_hash($newPw, PASSWORD_BCRYPT), $hint !== '' ? $hint : null]);
        sendJson(['ok' => true, 'hint' => $hint]);
    }

    if ($method === 'PATCH' && $path === '/auth/settings') {
        requireAuth($pdo);
        $body = readJsonBody();
        $idle = (int)($body['idleMinutes'] ?? 15);
        if (!in_array($idle, [0, 5, 15, 30], true)) {
            $idle = 15;
        }
        $reqReload = !empty($body['requireOnReload']) ? 1 : 0;
        $upd = $pdo->prepare('UPDATE vault_settings SET idle_minutes = ?, require_on_reload = ? WHERE id = 1');
        $upd->execute([$idle, $reqReload]);
        sendJson(['ok' => true, 'idleMinutes' => $idle, 'requireOnReload' => (bool)$reqReload]);
    }

    if ($method === 'POST' && $path === '/auth/reset-vault') {
        $body = readJsonBody();
        $answer = trim((string)($body['answer'] ?? ''));
        if (strcasecmp($answer, 'Kirana') !== 0) {
            sendJson(['error' => 'Jawaban tidak sesuai, reset ditolak'], 403);
        }
        $proofFiles = $pdo->query('SELECT file_name FROM trade_proofs')->fetchAll(PDO::FETCH_COLUMN);
        foreach ($proofFiles as $fn) {
            deleteProofFile((string)$fn);
        }
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach (['trade_proofs', 'trade_rule_checks', 'trade_presets', 'trades', 'rules', 'presets', 'auth_sessions', 'login_attempts', 'vault_settings'] as $tbl) {
            $pdo->exec("TRUNCATE TABLE {$tbl}");
        }
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        clearSessionCookie();
        sendJson(['ok' => true]);
    }

    // All routes below require authenticated session
    requireAuth($pdo);

    // ------------------------------------------------------------------
    // BOOTSTRAP & LIGHTWEIGHT META
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/meta') {
        sendJson(buildMetaPayload($pdo));
    }

    if ($method === 'GET' && $path === '/bootstrap') {
        sendJson(buildJournalPayload($pdo));
    }

    // ------------------------------------------------------------------
    // PAIRS
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/pairs') {
        $pairs = $pdo->query('SELECT code FROM pairs ORDER BY sort_order ASC, id ASC')->fetchAll(PDO::FETCH_COLUMN);
        sendJson(['pairs' => $pairs]);
    }

    if ($method === 'POST' && $path === '/pairs') {
        $body = readJsonBody();
        $code = strtoupper((string)preg_replace('/[^A-Za-z0-9._-]/', '', (string)($body['code'] ?? '')));
        if ($code === '' || strlen($code) > 24) {
            sendJson(['error' => 'Kode pair tidak valid'], 422);
        }
        $maxSort = (int)$pdo->query('SELECT COALESCE(MAX(sort_order), 0) FROM pairs')->fetchColumn();
        $ins = $pdo->prepare('INSERT IGNORE INTO pairs (code, sort_order) VALUES (?, ?)');
        $ins->execute([$code, $maxSort + 1]);
        sendJson(['ok' => true, 'code' => $code], 201);
    }

    if ($method === 'DELETE' && preg_match('#^/pairs/([A-Za-z0-9._-]+)$#', $path, $m)) {
        $code = strtoupper($m[1]);
        $used = $pdo->prepare('SELECT COUNT(*) FROM trades WHERE instrument = ?');
        $used->execute([$code]);
        if ((int)$used->fetchColumn() > 0) {
            sendJson(['error' => 'Pair sedang dipakai di catatan trade'], 409);
        }
        $del = $pdo->prepare('DELETE FROM pairs WHERE code = ?');
        $del->execute([$code]);
        sendJson(['ok' => true]);
    }

    // ------------------------------------------------------------------
    // PRESETS
    // ------------------------------------------------------------------
    if ($method === 'POST' && $path === '/presets') {
        $body = readJsonBody();
        $name = substr(trim((string)($body['name'] ?? '')), 0, 120);
        $desc = substr(trim((string)($body['description'] ?? '')), 0, 255);
        if ($name === '') {
            sendJson(['error' => 'Nama preset wajib diisi'], 422);
        }
        $code = nextCode($pdo, 'presets', 'P');
        $maxSort = (int)$pdo->query('SELECT COALESCE(MAX(sort_order), 0) FROM presets')->fetchColumn();
        $ins = $pdo->prepare('INSERT INTO presets (code, name, description, sort_order) VALUES (?, ?, ?, ?)');
        $ins->execute([$code, $name, $desc !== '' ? $desc : null, $maxSort + 1]);
        sendJson(['id' => $code, 'name' => $name, 'description' => $desc, 'ruleIds' => []], 201);
    }

    if ($method === 'PUT' && preg_match('#^/presets/(P-\d+)$#', $path, $m)) {
        $code = $m[1];
        $body = readJsonBody();
        $name = substr(trim((string)($body['name'] ?? '')), 0, 120);
        $desc = substr(trim((string)($body['description'] ?? '')), 0, 255);
        if ($name === '') {
            sendJson(['error' => 'Nama preset wajib diisi'], 422);
        }
        $upd = $pdo->prepare('UPDATE presets SET name = ?, description = ? WHERE code = ?');
        $upd->execute([$name, $desc !== '' ? $desc : null, $code]);
        sendJson(['ok' => true, 'id' => $code, 'name' => $name, 'description' => $desc]);
    }

    if ($method === 'DELETE' && preg_match('#^/presets/(P-\d+)$#', $path, $m)) {
        $del = $pdo->prepare('DELETE FROM presets WHERE code = ?');
        $del->execute([$m[1]]);
        sendJson(['ok' => true]);
    }

    // ------------------------------------------------------------------
    // RULES
    // ------------------------------------------------------------------
    if ($method === 'POST' && $path === '/rules') {
        $body = readJsonBody();
        $presetId = trim((string)($body['presetId'] ?? ''));
        $pChk = $pdo->prepare('SELECT code FROM presets WHERE code = ?');
        $pChk->execute([$presetId]);
        if (!$pChk->fetch()) {
            sendJson(['error' => 'Preset pemilik rule tidak ditemukan'], 422);
        }
        $name = substr(trim((string)($body['name'] ?? '')), 0, 200);
        if ($name === '') {
            sendJson(['error' => 'Nama aturan wajib diisi'], 422);
        }
        $type = ($body['type'] ?? 'checklist') === 'auto' ? 'auto' : 'checklist';
        $param = $type === 'auto' ? (string)($body['param'] ?? '') : null;
        $op = $type === 'auto' ? (string)($body['operator'] ?? '') : null;
        $val = $type === 'auto' ? (string)($body['value'] ?? '') : null;
        $code = nextCode($pdo, 'rules', 'R');
        $maxSort = (int)$pdo->query('SELECT COALESCE(MAX(sort_order), 0) FROM rules')->fetchColumn();

        $ins = $pdo->prepare(
            'INSERT INTO rules (code, preset_code, name, rule_type, param, operator, target_value, filter_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
        );
        $ins->execute([$code, $presetId, $name, $type, $param, $op, $val, $maxSort + 1]);
        sendJson([
            'id' => $code,
            'presetId' => $presetId,
            'name' => $name,
            'type' => $type,
            'param' => $param,
            'operator' => $op,
            'value' => $val,
            'filterActive' => false,
        ], 201);
    }

    if ($method === 'POST' && $path === '/rules/reset-filters') {
        $pdo->exec('UPDATE rules SET filter_active = 0');
        sendJson(['ok' => true]);
    }

    if ($method === 'PATCH' && preg_match('#^/rules/(R-\d+)$#', $path, $m)) {
        $code = $m[1];
        $body = readJsonBody();
        if (array_key_exists('filterActive', $body)) {
            $upd = $pdo->prepare('UPDATE rules SET filter_active = ? WHERE code = ?');
            $upd->execute([$body['filterActive'] ? 1 : 0, $code]);
        }
        if (array_key_exists('name', $body)) {
            $upd = $pdo->prepare('UPDATE rules SET name = ? WHERE code = ?');
            $upd->execute([substr(trim((string)$body['name']), 0, 200), $code]);
        }
        sendJson(['ok' => true]);
    }

    if ($method === 'DELETE' && preg_match('#^/rules/(R-\d+)$#', $path, $m)) {
        $del = $pdo->prepare('DELETE FROM rules WHERE code = ?');
        $del->execute([$m[1]]);
        sendJson(['ok' => true]);
    }

    // ------------------------------------------------------------------
    // TRADES (supports server-side pagination & filtering)
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/trades') {
        if (isset($_GET['page']) || isset($_GET['limit']) || isset($_GET['kind']) || isset($_GET['month']) || isset($_GET['q'])) {
            sendJson(queryTradesPaginated($pdo, $_GET));
        }
        $payload = buildJournalPayload($pdo);
        sendJson([
            'trades' => $payload['trades'],
            'pagination' => [
                'page' => 1,
                'limit' => count($payload['trades']),
                'total' => count($payload['trades']),
                'totalPages' => 1,
                'hasMore' => false,
            ],
        ]);
    }

    if ($method === 'POST' && $path === '/trades') {
        $body = readJsonBody();
        $clientId = trim((string)($body['id'] ?? ''));
        if ($clientId === '') {
            $clientId = 'tr-' . bin2hex(random_bytes(8));
        }
        $kind = ($body['kind'] ?? 'live') === 'backtest' ? 'backtest' : 'live';
        $date = (string)($body['date'] ?? date('Y-m-d'));
        $time = (string)($body['time'] ?? '14:30');
        if (strlen($time) === 5) {
            $time .= ':00';
        }
        $instrument = strtoupper(trim((string)($body['instrument'] ?? 'XAUUSD')));
        $tf = (string)($body['timeframe'] ?? 'H1');
        $session = (string)($body['session'] ?? 'London');
        $direction = ($body['direction'] ?? 'Buy') === 'Sell' ? 'Sell' : 'Buy';
        $mode = ($body['mode'] ?? 'price') === 'manual' ? 'manual' : 'price';
        $status = ($body['status'] ?? 'Win') === 'Lose' ? 'Lose' : 'Win';
        $risk = abs((float)($body['risk'] ?? 100));
        $notes = trim((string)($body['notes'] ?? ''));

        $pdo->beginTransaction();
        $insPair = $pdo->prepare('INSERT IGNORE INTO pairs (code, sort_order) VALUES (?, 99)');
        $insPair->execute([$instrument]);

        $ins = $pdo->prepare(
            'INSERT INTO trades (client_id, kind, trade_date, trade_time, instrument, timeframe, session, direction, entry_mode, entry_price, sl_price, tp_price, risk_usd, manual_rr, manual_pnl_abs, status, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $clientId,
            $kind,
            $date,
            $time,
            $instrument,
            $tf,
            $session,
            $direction,
            $mode,
            $mode === 'price' && isset($body['entry']) && $body['entry'] !== '' ? (float)$body['entry'] : null,
            $mode === 'price' && isset($body['sl']) && $body['sl'] !== '' ? (float)$body['sl'] : null,
            $mode === 'price' && isset($body['tp']) && $body['tp'] !== '' ? (float)$body['tp'] : null,
            $risk,
            $mode === 'manual' && isset($body['manualRR']) && $body['manualRR'] !== '' ? (float)$body['manualRR'] : null,
            $mode === 'manual' && isset($body['manualPnl']) && $body['manualPnl'] !== '' ? (float)$body['manualPnl'] : null,
            $status,
            $notes !== '' ? $notes : null,
        ]);
        $tradeId = (int)$pdo->lastInsertId();
        $savedImages = syncTradeRelations($pdo, $tradeId, $body, false);
        $pdo->commit();

        sendJson(['ok' => true, 'id' => $clientId, 'images' => $savedImages], 201);
    }

    if ($method === 'PUT' && preg_match('#^/trades/([A-Za-z0-9._-]+)$#', $path, $m)) {
        $clientId = $m[1];
        $find = $pdo->prepare('SELECT id FROM trades WHERE client_id = ?');
        $find->execute([$clientId]);
        $row = $find->fetch();
        if (!$row) {
            sendJson(['error' => 'Trade tidak ditemukan'], 404);
        }
        $tradeId = (int)$row['id'];
        $body = readJsonBody();
        $kind = ($body['kind'] ?? 'live') === 'backtest' ? 'backtest' : 'live';
        $date = (string)($body['date'] ?? date('Y-m-d'));
        $time = (string)($body['time'] ?? '14:30');
        if (strlen($time) === 5) {
            $time .= ':00';
        }
        $instrument = strtoupper(trim((string)($body['instrument'] ?? 'XAUUSD')));
        $tf = (string)($body['timeframe'] ?? 'H1');
        $session = (string)($body['session'] ?? 'London');
        $direction = ($body['direction'] ?? 'Buy') === 'Sell' ? 'Sell' : 'Buy';
        $mode = ($body['mode'] ?? 'price') === 'manual' ? 'manual' : 'price';
        $status = ($body['status'] ?? 'Win') === 'Lose' ? 'Lose' : 'Win';
        $risk = abs((float)($body['risk'] ?? 100));
        $notes = trim((string)($body['notes'] ?? ''));

        $pdo->beginTransaction();
        $insPair = $pdo->prepare('INSERT IGNORE INTO pairs (code, sort_order) VALUES (?, 99)');
        $insPair->execute([$instrument]);

        $upd = $pdo->prepare(
            'UPDATE trades SET kind = ?, trade_date = ?, trade_time = ?, instrument = ?, timeframe = ?, session = ?, direction = ?, entry_mode = ?, entry_price = ?, sl_price = ?, tp_price = ?, risk_usd = ?, manual_rr = ?, manual_pnl_abs = ?, status = ?, notes = ?
             WHERE id = ?'
        );
        $upd->execute([
            $kind,
            $date,
            $time,
            $instrument,
            $tf,
            $session,
            $direction,
            $mode,
            $mode === 'price' && isset($body['entry']) && $body['entry'] !== '' ? (float)$body['entry'] : null,
            $mode === 'price' && isset($body['sl']) && $body['sl'] !== '' ? (float)$body['sl'] : null,
            $mode === 'price' && isset($body['tp']) && $body['tp'] !== '' ? (float)$body['tp'] : null,
            $risk,
            $mode === 'manual' && isset($body['manualRR']) && $body['manualRR'] !== '' ? (float)$body['manualRR'] : null,
            $mode === 'manual' && isset($body['manualPnl']) && $body['manualPnl'] !== '' ? (float)$body['manualPnl'] : null,
            $status,
            $notes !== '' ? $notes : null,
            $tradeId,
        ]);
        $savedImages = syncTradeRelations($pdo, $tradeId, $body, true);
        $pdo->commit();

        sendJson(['ok' => true, 'id' => $clientId, 'images' => $savedImages]);
    }

    if ($method === 'PATCH' && preg_match('#^/trades/([A-Za-z0-9._-]+)/status$#', $path, $m)) {
        $clientId = $m[1];
        $body = readJsonBody();
        $nextStatus = ($body['status'] ?? '') === 'Lose' ? 'Lose' : 'Win';
        $upd = $pdo->prepare('UPDATE trades SET status = ? WHERE client_id = ?');
        $upd->execute([$nextStatus, $clientId]);
        sendJson(['ok' => true, 'status' => $nextStatus]);
    }

    if ($method === 'PATCH' && preg_match('#^/trades/([A-Za-z0-9._-]+)/rules/(R-\d+)$#', $path, $m)) {
        $clientId = $m[1];
        $ruleCode = $m[2];
        $find = $pdo->prepare('SELECT id FROM trades WHERE client_id = ?');
        $find->execute([$clientId]);
        $row = $find->fetch();
        if (!$row) {
            sendJson(['error' => 'Trade tidak ditemukan'], 404);
        }
        $body = readJsonBody();
        $isMet = !empty($body['isMet']) ? 1 : 0;
        $ins = $pdo->prepare(
            'INSERT INTO trade_rule_checks (trade_id, rule_code, is_met) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE is_met = VALUES(is_met)'
        );
        $ins->execute([(int)$row['id'], $ruleCode, $isMet]);
        sendJson(['ok' => true, 'isMet' => (bool)$isMet]);
    }

    if ($method === 'DELETE' && preg_match('#^/trades/([A-Za-z0-9._-]+)$#', $path, $m)) {
        $clientId = $m[1];
        $find = $pdo->prepare('SELECT id FROM trades WHERE client_id = ?');
        $find->execute([$clientId]);
        $row = $find->fetch();
        if (!$row) {
            sendJson(['ok' => true]);
        }
        $tradeId = (int)$row['id'];
        $pfStmt = $pdo->prepare('SELECT file_name FROM trade_proofs WHERE trade_id = ? AND file_name IS NOT NULL');
        $pfStmt->execute([$tradeId]);
        foreach ($pfStmt->fetchAll(PDO::FETCH_COLUMN) as $fn) {
            if ($fn) {
                deleteProofFile((string)$fn);
            }
        }
        $del = $pdo->prepare('DELETE FROM trades WHERE id = ?');
        $del->execute([$tradeId]);
        sendJson(['ok' => true]);
    }

    // ------------------------------------------------------------------
    // PROOFS (authenticated binary streaming directly from DB + legacy disk fallback)
    // ------------------------------------------------------------------
    if ($method === 'GET' && preg_match('#^/proofs/([A-Za-z0-9._-]+)$#', $path, $m)) {
        $stmt = $pdo->prepare('SELECT file_name, file_data, mime_type, size_kb FROM trade_proofs WHERE client_id = ? LIMIT 1');
        $stmt->execute([$m[1]]);
        $pf = $stmt->fetch();
        if (!$pf) {
            sendJson(['error' => 'Bukti tidak ditemukan'], 404);
        }

        $blob = $pf['file_data'] ?? null;
        if (is_string($blob) && $blob !== '') {
            $size = strlen($blob);
            $etag = '"' . md5($m[1] . ':' . $size . ':' . md5($blob)) . '"';
            header('ETag: ' . $etag);
            header('Cache-Control: private, max-age=604800, immutable');
            if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
                http_response_code(304);
                exit;
            }
            header('Content-Type: ' . (string)$pf['mime_type']);
            header('Content-Length: ' . $size);
            echo $blob;
            exit;
        }

        $fileName = (string)($pf['file_name'] ?? '');
        $full = $fileName !== '' ? resolveProofPath($fileName) : null;
        if ($full === null) {
            sendJson(['error' => 'Data bukti gambar tidak ditemukan'], 404);
        }
        $mtime = (int)@filemtime($full);
        $size = (int)@filesize($full);
        $etag = '"' . md5($m[1] . ':' . $mtime . ':' . $size) . '"';
        header('ETag: ' . $etag);
        header('Cache-Control: private, max-age=604800, immutable');
        if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
            http_response_code(304);
            exit;
        }
        header('Content-Type: ' . (string)$pf['mime_type']);
        header('Content-Length: ' . $size);
        readfile($full);
        exit;
    }

    if ($method === 'DELETE' && preg_match('#^/proofs/([A-Za-z0-9._-]+)$#', $path, $m)) {
        $stmt = $pdo->prepare('SELECT id, file_name FROM trade_proofs WHERE client_id = ? LIMIT 1');
        $stmt->execute([$m[1]]);
        $pf = $stmt->fetch();
        if ($pf) {
            if (!empty($pf['file_name'])) {
                deleteProofFile((string)$pf['file_name']);
            }
            $del = $pdo->prepare('DELETE FROM trade_proofs WHERE id = ?');
            $del->execute([$pf['id']]);
        }
        sendJson(['ok' => true]);
    }

    // ------------------------------------------------------------------
    // BACKUP EXPORT
    // ------------------------------------------------------------------
    if ($method === 'GET' && $path === '/backup/export') {
        $payload = buildJournalPayload($pdo);
        header('Content-Disposition: attachment; filename="lembar-backup-' . date('Y-m-d') . '.json"');
        sendJson($payload);
    }

    sendJson(['error' => 'Not found', 'path' => $path], 404);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    sendJson(['error' => 'Server error: ' . $e->getMessage()], 500);
}
