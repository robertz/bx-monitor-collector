-- What bx-monitor 0.5.0 added (docs/PROTOCOL.md): the counts that are charted
-- are columns; thread states, the machine, connection pools, failed queries and
-- the per-log counts go in Extras. Fingerprint is a registration's hashes of the
-- server's configuration, as JSON.

ALTER TABLE Heartbeats ADD COLUMN Status4xx BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN Status5xx BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN QueryErrorCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN LogWarnCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN LogErrorCount BIGINT NULL;
ALTER TABLE Servers ADD COLUMN Fingerprint TEXT NULL;
