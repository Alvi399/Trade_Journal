SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Pengaturan brankas & kata sandi akses (single-owner vault)
CREATE TABLE IF NOT EXISTS vault_settings (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  password_hash VARCHAR(255) NOT NULL COMMENT 'bcrypt hash',
  password_hint VARCHAR(160) DEFAULT NULL,
  idle_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15 COMMENT '0 = nonaktif',
  require_on_reload TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Sesi autentikasi server-side (untuk Cookie HttpOnly)
CREATE TABLE IF NOT EXISTS auth_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64) NOT NULL COMMENT 'SHA-256 dari token cookie mentah',
  user_agent VARCHAR(255) DEFAULT NULL,
  ip_address VARCHAR(45) DEFAULT NULL,
  last_activity_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_auth_sessions_token (token_hash),
  KEY idx_auth_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Daftar pair / instrumen kustom
CREATE TABLE IF NOT EXISTS pairs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(24) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pairs_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Preset aturan (setiap rule wajib dimiliki oleh satu preset)
CREATE TABLE IF NOT EXISTS presets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(12) NOT NULL COMMENT 'Format P-01, P-02, dst',
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) DEFAULT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_presets_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Daftar aturan kustom di dalam preset
CREATE TABLE IF NOT EXISTS rules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(12) NOT NULL COMMENT 'Format R-01, R-02, dst',
  preset_code VARCHAR(12) NOT NULL,
  name VARCHAR(200) NOT NULL,
  rule_type ENUM('checklist', 'auto') NOT NULL DEFAULT 'checklist',
  param VARCHAR(32) DEFAULT NULL,
  operator VARCHAR(8) DEFAULT NULL,
  target_value VARCHAR(64) DEFAULT NULL,
  filter_active TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_rules_code (code),
  KEY idx_rules_preset (preset_code),
  CONSTRAINT fk_rules_preset FOREIGN KEY (preset_code) REFERENCES presets(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Catatan trade utama (live = jurnal harian, backtest = simulasi)
CREATE TABLE IF NOT EXISTS trades (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  client_id VARCHAR(48) NOT NULL COMMENT 'ID string unik seperti tr-01 atau UUID',
  kind ENUM('live', 'backtest') NOT NULL DEFAULT 'live',
  trade_date DATE NOT NULL,
  trade_time TIME NOT NULL DEFAULT '14:30:00',
  instrument VARCHAR(24) NOT NULL,
  timeframe ENUM('W', 'D', 'H4', 'H1', 'm30', 'm15') NOT NULL DEFAULT 'H1',
  session ENUM('Asia', 'London', 'New York') NOT NULL DEFAULT 'London',
  direction ENUM('Buy', 'Sell') NOT NULL DEFAULT 'Buy',
  entry_mode ENUM('price', 'manual') NOT NULL DEFAULT 'price',
  entry_price DECIMAL(18, 6) DEFAULT NULL,
  sl_price DECIMAL(18, 6) DEFAULT NULL,
  tp_price DECIMAL(18, 6) DEFAULT NULL,
  risk_usd DECIMAL(12, 2) NOT NULL DEFAULT 100.00,
  manual_rr DECIMAL(8, 2) DEFAULT NULL,
  manual_pnl_abs DECIMAL(12, 2) DEFAULT NULL,
  status ENUM('Win', 'Lose') NOT NULL DEFAULT 'Win',
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trades_client_id (client_id),
  KEY idx_trades_kind_date (kind, trade_date DESC, trade_time DESC),
  KEY idx_trades_kind_date_id (kind, trade_date DESC, trade_time DESC, id DESC),
  KEY idx_trades_kind_inst_date (kind, instrument, trade_date DESC),
  KEY idx_trades_kind_status_date (kind, status, trade_date DESC),
  KEY idx_trades_instrument (instrument),
  KEY idx_trades_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Relasi M:N antara trades dan presets
CREATE TABLE IF NOT EXISTS trade_presets (
  trade_id BIGINT UNSIGNED NOT NULL,
  preset_code VARCHAR(12) NOT NULL,
  PRIMARY KEY (trade_id, preset_code),
  CONSTRAINT fk_tp_trade FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE,
  CONSTRAINT fk_tp_preset FOREIGN KEY (preset_code) REFERENCES presets(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Status kepatuhan aturan tipe checklist per trade
CREATE TABLE IF NOT EXISTS trade_rule_checks (
  trade_id BIGINT UNSIGNED NOT NULL,
  rule_code VARCHAR(12) NOT NULL,
  is_met TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (trade_id, rule_code),
  CONSTRAINT fk_trc_trade FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE,
  CONSTRAINT fk_trc_rule FOREIGN KEY (rule_code) REFERENCES rules(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Arsip gambar bukti transaksi terkompresi di dalam database (maks 4 gambar per trade)
CREATE TABLE IF NOT EXISTS trade_proofs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  client_id VARCHAR(48) NOT NULL,
  trade_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(120) DEFAULT NULL,
  file_data MEDIUMBLOB DEFAULT NULL,
  mime_type VARCHAR(40) NOT NULL DEFAULT 'image/webp',
  caption VARCHAR(120) DEFAULT NULL,
  size_kb INT UNSIGNED NOT NULL DEFAULT 0,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_proofs_client_id (client_id),
  KEY idx_proofs_trade (trade_id, sort_order),
  CONSTRAINT fk_proofs_trade FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Rate limit login sederhana per IP
CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip_address VARCHAR(45) NOT NULL,
  attempted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_login_attempts_ip_time (ip_address, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
