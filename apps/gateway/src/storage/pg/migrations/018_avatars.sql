CREATE TABLE IF NOT EXISTS live_avatars (
 live_id text PRIMARY KEY REFERENCES lives(id) ON DELETE CASCADE,
 preset smallint NOT NULL CHECK(preset BETWEEN 0 AND 5),
 palette smallint NOT NULL CHECK(palette BETWEEN 0 AND 5),
 accessory smallint NOT NULL CHECK(accessory BETWEEN 0 AND 5)
);
