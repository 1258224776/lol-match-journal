// Package offline exposes the exact statistics export for isolated SQL tests.
package offline

import _ "embed"

// StatsSQL remains available when integration tests run from a standalone binary.
//
//go:embed stats.sql
var StatsSQL string
