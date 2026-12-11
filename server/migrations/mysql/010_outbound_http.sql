-- The optional `http` field of a heartbeat (docs/PROTOCOL.md): outbound calls, the
-- ones that failed and the time they took, as columns so they can be charted.
-- The per-host numbers, the slowest calls and the task runs go in Extras.

ALTER TABLE Heartbeats ADD COLUMN HttpCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN HttpErrorCount BIGINT NULL;
ALTER TABLE Heartbeats ADD COLUMN HttpMs DOUBLE NULL;
