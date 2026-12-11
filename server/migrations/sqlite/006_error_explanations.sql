-- A model's note on an error group: one per group, replaced when asked again.

CREATE TABLE ErrorExplanations (
	ErrorGroupId CHAR(36) NOT NULL PRIMARY KEY,
	Summary      TEXT NOT NULL,
	Cause        TEXT NOT NULL,
	NextStep     TEXT NOT NULL,
	Model        VARCHAR(255) NOT NULL,
	CreatedAt    BIGINT NOT NULL,
	CONSTRAINT FkErrorExplanationsGroup FOREIGN KEY (ErrorGroupId) REFERENCES ErrorGroups (Id) ON DELETE CASCADE
);
