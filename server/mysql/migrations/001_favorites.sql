-- Proposed MySQL 8.0+ schema for an isolated synthetic test database ONLY.
-- Not yet approved for production migration. The authenticated user ID comes
-- from Supabase Auth; the application must coordinate account deletion.
CREATE TABLE favorite_user_locks (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB;

CREATE TABLE favorites (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  target_id VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY favorite_identity (user_id, kind, target_id),
  KEY favorites_by_user_created (user_id, created_at),
  CONSTRAINT favorites_kind_check CHECK (kind IN ('tool', 'toolkit', 'workflow', 'integration')),
  CONSTRAINT favorites_target_check CHECK (CHAR_LENGTH(target_id) BETWEEN 1 AND 200)
) ENGINE=InnoDB;
