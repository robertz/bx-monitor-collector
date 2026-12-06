-- The protocol's optional fields (docs/PROTOCOL.md, "Optional fields"). Every
-- new heartbeat column is NULL for an agent that doesn't send its field.
-- Extras is JSON: { pools, slowRequests, datasources, slowQueries }, each key
-- there only when the heartbeat had it. Deploys has a row for each time a
-- server registered with another startedAt or appVersion than it had.

ALTER TABLE Servers ADD COLUMN AppVersion VARCHAR(100) NOT NULL DEFAULT '';

ALTER TABLE Heartbeats ADD COLUMN GcCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN GcTimeMs DOUBLE NULL;
ALTER TABLE Heartbeats ADD COLUMN InFlightCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN InFlightOldestMs DOUBLE NULL;
ALTER TABLE Heartbeats ADD COLUMN InFlightOldestRoute VARCHAR(500) NULL;
ALTER TABLE Heartbeats ADD COLUMN DbCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN DbMs DOUBLE NULL;
ALTER TABLE Heartbeats ADD COLUMN QueryCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN QueryMs DOUBLE NULL;
ALTER TABLE Heartbeats ADD COLUMN QueryP95Ms DOUBLE NULL;
ALTER TABLE Heartbeats ADD COLUMN Extras MEDIUMTEXT NULL;

CREATE TABLE Deploys (
	Id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
	ServerId     CHAR(36) NOT NULL,
	DeployedAt   BIGINT NOT NULL,
	AppVersion   VARCHAR(100) NOT NULL DEFAULT '',
	AgentVersion VARCHAR(50) NOT NULL DEFAULT '',
	CONSTRAINT FkDeploysServer FOREIGN KEY (ServerId) REFERENCES Servers (Id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX IxDeploysServerAt ON Deploys (ServerId, DeployedAt);
CREATE INDEX IxDeploysAt ON Deploys (DeployedAt);
