-- Preserve account spelling while reserving its case-insensitive login identity.
CREATE UNIQUE INDEX users_username_casefold_uidx ON users (lower(username));
