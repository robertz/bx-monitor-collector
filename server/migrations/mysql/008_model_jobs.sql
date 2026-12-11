-- Each time a person has a model explain an error or diagnose a server: when it
-- started, when it ended and what went wrong. It outlives a restart, and counting
-- its rows is how the hourly cap is kept. Id counts up, which is the order they began in. Rows a day old are dropped as new ones arrive.

CREATE TABLE ModelJobs (
	Id         BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
	Kind       VARCHAR(20) NOT NULL,
	SubjectId  CHAR(36) NOT NULL,
	StartedAt  BIGINT NOT NULL,
	FinishedAt BIGINT NULL,
	Error      TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxModelJobsSubject ON ModelJobs (Kind, SubjectId, StartedAt);
CREATE INDEX IxModelJobsStarted ON ModelJobs (StartedAt);
