// Command envcheck checks the local toolchain and drivers without network access.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"runtime/debug"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

func main() {
	// Parsing verifies driver availability; it does not open a database connection.
	if _, err := pgxpool.ParseConfig("postgres://localhost/lol?sslmode=disable"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if _, err := redis.ParseURL("redis://localhost:6379/0"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	dependencies := map[string]string{}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, dep := range info.Deps {
			dependencies[dep.Path] = dep.Version
		}
	}
	result := map[string]any{
		"go": runtime.Version(), "os": runtime.GOOS, "arch": runtime.GOARCH,
		"driver_config_check": "ok", "dependencies": dependencies,
	}
	encoder := json.NewEncoder(os.Stdout)
	encoder.SetIndent("", "  ")
	if err := encoder.Encode(result); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
