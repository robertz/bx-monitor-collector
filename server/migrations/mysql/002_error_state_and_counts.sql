-- An error group can be resolved (it comes back if the error does) or muted
-- (it stays hidden). ErrorCounts keeps how many times each group occurred in
-- each 5 minutes, for the trend bars and for counts within a time range.

ALTER TABLE ErrorGroups ADD COLUMN ResolvedAt BIGINT NULL;
ALTER TABLE ErrorGroups ADD COLUMN MutedAt BIGINT NULL;

CREATE TABLE ErrorCounts (
	ErrorGroupId CHAR(36) NOT NULL,
	Bucket       BIGINT NOT NULL,
	Count        INT NOT NULL,
	PRIMARY KEY (ErrorGroupId, Bucket),
	CONSTRAINT FkErrorCountsGroup FOREIGN KEY (ErrorGroupId) REFERENCES ErrorGroups (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxErrorCountsBucket ON ErrorCounts (Bucket);
