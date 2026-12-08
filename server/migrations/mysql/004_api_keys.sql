-- API keys made in the dashboard, one per person, beside those in MONITOR_API_KEYS.
-- Only a key's SHA-256 is kept; Prefix is its first characters, to tell keys
-- apart by eye. A server remembers the key it last registered with (NULL: one
-- from MONITOR_API_KEYS).

CREATE TABLE ApiKeys (
	Id         CHAR(36) NOT NULL PRIMARY KEY,
	Name       VARCHAR(255) NOT NULL,
	KeyHash    CHAR(64) NOT NULL,
	Prefix     VARCHAR(20) NOT NULL,
	CreatedAt  BIGINT NOT NULL,
	LastUsedAt BIGINT NULL,
	RevokedAt  BIGINT NULL,
	CONSTRAINT UqApiKeysHash UNIQUE (KeyHash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE Servers ADD COLUMN ApiKeyId CHAR(36) NULL;
