-- Diagnoses are kept, not replaced: the page shows the newest and lists the
-- earlier ones, and what a person said about a finding (wrong, fixed) rides in
-- its Findings JSON and is told to the model next time. Unknowns is what the
-- model said it couldn't tell. Reason is who asked: a person ('asked'), a
-- deploy, or an alert.
--
-- ThreadDumps holds, per server, the latest dump asked of its agent: a row
-- with no TakenAt is one still waited for (docs/PROTOCOL.md, "Asking the
-- emitter for something").

CREATE TABLE Diagnoses (
	Id        BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
	ServerId  CHAR(36) NOT NULL,
	Overview  TEXT NOT NULL,
	Findings  TEXT NOT NULL,
	Unknowns  TEXT NOT NULL,
	Model     VARCHAR(255) NOT NULL,
	Reason    VARCHAR(20) NOT NULL DEFAULT 'asked',
	CreatedAt BIGINT NOT NULL,
	CONSTRAINT FkDiagnosesServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxDiagnosesServer ON Diagnoses (ServerId, Id);
CREATE INDEX IxDiagnosesCreated ON Diagnoses (CreatedAt);

INSERT INTO Diagnoses ( ServerId, Overview, Findings, Unknowns, Model, Reason, CreatedAt )
SELECT ServerId, Overview, Findings, '[]', Model, 'asked', CreatedAt FROM ServerDiagnoses;

DROP TABLE ServerDiagnoses;

CREATE TABLE ThreadDumps (
	ServerId    CHAR(36) NOT NULL PRIMARY KEY,
	RequestedAt BIGINT NOT NULL,
	TakenAt     BIGINT NULL,
	ThreadCount INT NULL,
	Truncated   INT NOT NULL DEFAULT 0,
	Body        MEDIUMTEXT NULL,
	CONSTRAINT FkThreadDumpsServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
