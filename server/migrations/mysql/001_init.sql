-- The MySQL/MariaDB twin of migrations/sqlite/001_init.sql: same tables and
-- columns. Every *At column is UTC epoch milliseconds; JSON columns are text.

CREATE TABLE Servers (
	Id                   CHAR(36) NOT NULL PRIMARY KEY,
	AgentId              CHAR(36) NOT NULL,
	Name                 VARCHAR(255) NOT NULL,
	Environment          VARCHAR(100) NOT NULL DEFAULT '',
	Tags                 MEDIUMTEXT NOT NULL,
	Host                 VARCHAR(255) NOT NULL DEFAULT '',
	BoxlangVersion       VARCHAR(100) NOT NULL DEFAULT '',
	JavaVersion          VARCHAR(100) NOT NULL DEFAULT '',
	Os                   VARCHAR(255) NOT NULL DEFAULT '',
	RuntimeType          VARCHAR(50) NOT NULL DEFAULT 'unknown',
	Modules              MEDIUMTEXT NOT NULL,
	AgentVersion         VARCHAR(50) NOT NULL DEFAULT '',
	StartedAt            BIGINT NULL,
	RegisteredAt         BIGINT NOT NULL,
	LastHeartbeatAt      BIGINT NULL,
	LastHeartbeatId      BIGINT NULL,
	LastReportedStatus   VARCHAR(20) NULL,
	UptimeSec            BIGINT NULL,
	StoppedAt            BIGINT NULL,
	StopReason           VARCHAR(100) NULL,
	HeartbeatIntervalSec INT NOT NULL,
	CONSTRAINT UqServersAgentId UNIQUE (AgentId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Heartbeats (
	Id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
	ServerId           CHAR(36) NOT NULL,
	ReceivedAt         BIGINT NOT NULL,
	Status             VARCHAR(20) NOT NULL,
	UptimeSec          BIGINT NULL,
	HeapUsed           BIGINT NULL,
	HeapMax            BIGINT NULL,
	NonHeapUsed        BIGINT NULL,
	ThreadCount        INT NULL,
	CpuLoad            DOUBLE NULL,
	RequestCount       BIGINT NULL,
	RequestErrorCount  BIGINT NULL,
	P50Ms              DOUBLE NULL,
	P95Ms              DOUBLE NULL,
	Checks             MEDIUMTEXT NOT NULL,
	Routes             MEDIUMTEXT NOT NULL,
	ReportedErrorCount INT NOT NULL DEFAULT 0,
	DroppedErrors      INT NOT NULL DEFAULT 0,
	CONSTRAINT FkHeartbeatsServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxHeartbeatsServerReceived ON Heartbeats (ServerId, ReceivedAt);
CREATE INDEX IxHeartbeatsReceived ON Heartbeats (ReceivedAt);

CREATE TABLE ErrorGroups (
	Id          CHAR(36) NOT NULL PRIMARY KEY,
	ServerId    CHAR(36) NOT NULL,
	Fingerprint VARCHAR(64) NOT NULL,
	Type        VARCHAR(255) NOT NULL DEFAULT '',
	Message     TEXT NOT NULL,
	Count       BIGINT NOT NULL DEFAULT 0,
	FirstSeenAt BIGINT NOT NULL,
	LastSeenAt  BIGINT NOT NULL,
	CONSTRAINT UqErrorGroupsServerFingerprint UNIQUE (ServerId, Fingerprint),
	CONSTRAINT FkErrorGroupsServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxErrorGroupsLastSeen ON ErrorGroups (LastSeenAt);

CREATE TABLE Errors (
	Id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
	ErrorGroupId CHAR(36) NOT NULL,
	OccurredAt   BIGINT NOT NULL,
	Message      TEXT NOT NULL,
	Detail       MEDIUMTEXT NOT NULL,
	StackTrace   MEDIUMTEXT NOT NULL,
	Context      MEDIUMTEXT NOT NULL,
	CONSTRAINT FkErrorsGroup FOREIGN KEY (ErrorGroupId) REFERENCES ErrorGroups (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxErrorsGroup ON Errors (ErrorGroupId, Id);
CREATE INDEX IxErrorsOccurred ON Errors (OccurredAt);

CREATE TABLE Sessions (
	IdHash    CHAR(64) NOT NULL PRIMARY KEY,
	Data      MEDIUMTEXT NOT NULL,
	ExpiresAt BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxSessionsExpires ON Sessions (ExpiresAt);
