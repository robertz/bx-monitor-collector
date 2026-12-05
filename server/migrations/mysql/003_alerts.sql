-- Alerting. AlertStates remembers what was last said about each server and
-- check, so a restart doesn't say it again. An error group with no AlertedAt
-- hasn't been announced yet; the groups already here count as announced.

ALTER TABLE ErrorGroups ADD COLUMN AlertedAt BIGINT NULL;
UPDATE ErrorGroups SET AlertedAt = 0;

CREATE TABLE AlertStates (
	AlertKey  VARCHAR(190) NOT NULL PRIMARY KEY,
	State     VARCHAR(30) NOT NULL,
	ChangedAt BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
