-- The servers page sums a day of every server's heartbeats on each poll, and a
-- server's page sums a day of its own. Heartbeat rows are wide (routes, checks,
-- extras), so the two indexes now carry the counts those sums read and the rows
-- themselves are left alone. Each replaces the narrower index it starts with.

CREATE INDEX IxHeartbeatsTotals ON Heartbeats (ReceivedAt, ServerId, ReportedErrorCount, DroppedErrors, RequestCount);
CREATE INDEX IxHeartbeatsServerTotals ON Heartbeats (ServerId, ReceivedAt, ReportedErrorCount, DroppedErrors);
DROP INDEX IxHeartbeatsReceived ON Heartbeats;
DROP INDEX IxHeartbeatsServerReceived ON Heartbeats;
