// enrich_history is an operator-only replay of already-bound, already-stored
// matches. It is never shipped in the Windows installer or exposed by HTTP.
package main

import (
	"bufio"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

func main() {
	source := flag.String("source", "", "private page directory for offline export")
	file := flag.String("file", "", "private normalized gzip file")
	platform := flag.String("platform", "HN1", "expected platform of private source")
	apply := flag.Bool("apply", false, "enrich existing matches in the explicitly configured database")
	flag.Parse()
	var err error
	if *source != "" && !*apply {
		err = export(*source, *file, *platform)
	} else if *source == "" && *apply {
		err = importExisting(*file)
	} else {
		err = errors.New("choose offline export or explicit apply")
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "History enrichment failed:", err)
		os.Exit(1)
	}
}

type sourcePage struct {
	Games []struct {
		JSON struct {
			GameID       json.Number `json:"gameId"`
			Participants []struct {
				PUUID string `json:"puuid"`
			} `json:"participants"`
		} `json:"json"`
	} `json:"games"`
}

func export(directory, out, platform string) error {
	files, err := filepath.Glob(filepath.Join(directory, "page-*.json"))
	if err != nil || len(files) == 0 {
		return errors.New("no source pages")
	}
	var common map[string]bool
	for _, file := range files {
		raw, e := os.ReadFile(file)
		if e != nil {
			return errors.New("source read failed")
		}
		var p sourcePage
		if json.Unmarshal(raw, &p) != nil {
			return errors.New("source envelope invalid")
		}
		for _, g := range p.Games {
			if g.JSON.GameID == "0" {
				continue
			}
			present := map[string]bool{}
			for _, p := range g.JSON.Participants {
				if p.PUUID != "" {
					present[p.PUUID] = true
				}
			}
			if common == nil {
				common = present
			} else {
				for id := range common {
					if !present[id] {
						delete(common, id)
					}
				}
			}
		}
	}
	if len(common) != 1 {
		return errors.New("source does not establish exactly one common player")
	}
	identity := backend.Identity{PlatformID: platform}
	for id := range common {
		identity.PUUID = id
	}
	f, err := os.OpenFile(out, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return errors.New("output already exists or is inaccessible")
	}
	ok := false
	defer func() {
		f.Close()
		if !ok {
			os.Remove(out)
		}
	}()
	z := gzip.NewWriter(f)
	encoder := json.NewEncoder(z)
	count, maxBytes := 0, 0
	seen := map[string]bool{}
	for _, file := range files {
		raw, e := os.ReadFile(file)
		if e != nil {
			return errors.New("source read failed")
		}
		p, e := gameclient.DecodePage(raw, identity, 2400)
		if e != nil {
			return fmt.Errorf("source page validation: %w", e)
		}
		for _, g := range p.Games {
			if seen[g.GameID()] {
				continue
			}
			seen[g.GameID()] = true
			b, e := json.Marshal(g)
			if e != nil {
				return e
			}
			maxBytes = max(maxBytes, len(b))
			if len(b) > 2*1024*1024 {
				return errors.New("single match exceeds request limit")
			}
			if e = encoder.Encode(g); e != nil {
				return errors.New("normalized output write failed")
			}
			count++
		}
	}
	if err = z.Close(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	ok = true
	fmt.Printf("Exported %d validated matches; maximum match payload %d bytes. No identities logged.\n", count, maxBytes)
	return nil
}

func importExisting(path string) error {
	database := os.Getenv("DATABASE_NAME")
	if database != "lol" && !strings.HasPrefix(database, "lol_verify_") {
		return errors.New("explicit permitted DATABASE_NAME required")
	}
	password, e := os.ReadFile("/run/secrets/postgres_app")
	if e != nil {
		return errors.New("database secret unavailable")
	}
	cfg, e := pgxpool.ParseConfig("host=postgres user=lol_app sslmode=disable")
	if e != nil {
		return e
	}
	cfg.ConnConfig.Database = database
	cfg.ConnConfig.Password = strings.TrimSpace(string(password))
	clear(password)
	cfg.MaxConns = 2
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "10000"
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	pool, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		return errors.New("database unavailable")
	}
	defer pool.Close()
	repo := &backend.Store{Pool: pool}
	f, e := os.Open(path)
	if e != nil {
		return errors.New("normalized source unavailable")
	}
	defer f.Close()
	z, e := gzip.NewReader(f)
	if e != nil {
		return errors.New("invalid compressed source")
	}
	defer z.Close()
	scan := bufio.NewScanner(io.LimitReader(z, 512*1024*1024))
	scan.Buffer(make([]byte, 64*1024), 2*1024*1024)
	count, changed, duplicates := 0, 0, 0
	var owner, account, platform, collector string
	for scan.Scan() {
		if count >= 10000 {
			return errors.New("operator replay record limit")
		}
		var match backend.MatchUpload
		if json.Unmarshal(scan.Bytes(), &match) != nil || match.Normalize() != nil {
			return errors.New("normalized source failed validation")
		}
		if count == 0 {
			platform, collector = match.PlatformID, match.CollectorPUUID
			if e = pool.QueryRow(ctx, "SELECT user_id,id FROM user_game_accounts WHERE platform_id=$1 AND puuid=$2", platform, collector).Scan(&owner, &account); e != nil {
				return errors.New("source identity is not bound")
			}
		}
		if match.PlatformID != platform || match.CollectorPUUID != collector || match.QueueID != 2400 {
			return errors.New("replay scope changed")
		}
		var exists bool
		if e = pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM matches WHERE game_id=$1)", match.GameID()).Scan(&exists); e != nil || !exists {
			return errors.New("replay may only enrich already-stored matches")
		}
		result, e := repo.Ingest(ctx, owner, account, match)
		if e != nil {
			return fmt.Errorf("existing match enrichment rejected at record %d", count+1)
		}
		count++
		if result.Duplicate {
			duplicates++
		} else {
			changed++
		}
		if count%100 == 0 {
			fmt.Printf("Processed %d; enriched %d; unchanged %d\n", count, changed, duplicates)
		}
	}
	if scan.Err() != nil {
		return errors.New("normalized source read failed")
	}
	fmt.Printf("Replay complete: %d records, %d enriched, %d unchanged.\n", count, changed, duplicates)
	return nil
}
