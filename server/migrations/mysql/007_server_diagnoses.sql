-- A model's read of a server's numbers: one per server, replaced when asked again.
-- Findings is a JSON array of { issue, evidence, fix }.

CREATE TABLE ServerDiagnoses (
	ServerId  CHAR(36) NOT NULL PRIMARY KEY,
	Overview  TEXT NOT NULL,
	Findings  TEXT NOT NULL,
	Model     VARCHAR(255) NOT NULL,
	CreatedAt BIGINT NOT NULL,
	CONSTRAINT FkServerDiagnosesServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
