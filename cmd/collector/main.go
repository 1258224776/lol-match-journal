package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"lol.local/arena/internal/capture"
	"os"
	"os/signal"
	"path/filepath"
	"time"
)

func main() {
	if e := run(); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
func run() error {
	lock := flag.String("lockfile", "", "path to the running League client lockfile (required)")
	out := flag.String("out", "samples/private", "private raw sample directory")
	duration := flag.Duration("duration", 30*time.Second, "live capture duration; 0s for settlement only")
	wanted := flag.String("game-id", "", "explicit game ID; otherwise read current gameflow session")
	flag.Parse()
	if *lock == "" {
		flag.Usage()
		return fmt.Errorf("-lockfile is required")
	}
	if *duration < 0 || *duration > 4*time.Hour {
		return fmt.Errorf("duration must be 0s..4h")
	}
	b, e := os.ReadFile(*lock)
	if e != nil {
		return e
	}
	auth, e := capture.ParseLockfile(string(b))
	if e != nil {
		return e
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	client := capture.Client()
	session, sessionErr := capture.Get(ctx, client, auth.Port, "/lol-gameflow/v1/session", auth.Password)
	id := *wanted
	if id == "" {
		if sessionErr != nil {
			return fmt.Errorf("read gameflow: %w", sessionErr)
		}
		id, e = capture.GameID(session)
		if e != nil {
			return e
		}
	}
	if !capture.ValidID(id) {
		return fmt.Errorf("game-id must be a positive integer string")
	}
	dir := filepath.Join(*out, id+"-"+time.Now().UTC().Format("20060102T150405.000000000Z"))
	if e = os.MkdirAll(dir, 0o700); e != nil {
		return e
	}
	save := func(name string, data []byte) error {
		envelope := struct {
			GameID     string          `json:"game_id"`
			CapturedAt time.Time       `json:"captured_at"`
			Payload    json.RawMessage `json:"payload"`
		}{id, time.Now().UTC(), data}
		b, e := json.MarshalIndent(envelope, "", "  ")
		if e != nil {
			return e
		}
		return os.WriteFile(filepath.Join(dir, name), b, 0o600)
	}
	if sessionErr == nil {
		current, err := capture.GameID(session)
		if err == nil && current == id {
			if e = save("gameflow.json", session); e != nil {
				return e
			}
		}
	}
	fmt.Println("Capture directory:", dir, "gameId:", id)
	deadline := time.Now().Add(*duration)
	index := 0
	for time.Now().Before(deadline) && ctx.Err() == nil {
		// Never attach samples from the next game to the locked game ID.
		current, err := capture.Get(ctx, client, auth.Port, "/lol-gameflow/v1/session", auth.Password)
		if err != nil {
			fmt.Println("Gameflow unavailable; stopping live capture.")
			break
		}
		currentID, err := capture.GameID(current)
		if err != nil || currentID != id {
			fmt.Println("Game ID changed or ended; stopping live capture.")
			break
		}
		live, err := capture.Get(ctx, client, 2999, "/liveclientdata/allgamedata", "")
		if err != nil {
			fmt.Println("Live sample unavailable:", err)
		} else {
			after, checkErr := capture.Get(ctx, client, auth.Port, "/lol-gameflow/v1/session", auth.Password)
			afterID, idErr := capture.GameID(after)
			if checkErr != nil || idErr != nil || afterID != id {
				fmt.Println("Session changed during sample; discarded.")
				break
			}
			if e = save(fmt.Sprintf("live-%05d.json", index), live); e != nil {
				return e
			}
			index++
			fmt.Println("Saved live sample", index)
		}
		remaining := time.Until(deadline)
		if remaining <= 0 {
			break
		}
		timer := time.NewTimer(min(5*time.Second, remaining))
		select {
		case <-ctx.Done():
			timer.Stop()
		case <-timer.C:
		}
	}
	endCtx, cancel := context.WithTimeout(context.Background(), 7*time.Second)
	defer cancel()
	panel, err := capture.Get(endCtx, client, auth.Port, "/lol-match-history/v1/games/"+id, auth.Password)
	if err != nil {
		fmt.Println("Settlement not available yet. After the game, rerun with -duration 0s -game-id", id)
		fmt.Println("Saved live samples:", index)
		return nil
	}
	// The candidate LCU endpoint is checked against its returned ID before saving.
	var matchID struct {
		GameID json.RawMessage `json:"gameId"`
	}
	if e = json.Unmarshal(panel, &matchID); e != nil {
		return e
	}
	var panelID string
	if e = json.Unmarshal(matchID.GameID, &panelID); e != nil {
		panelID = string(matchID.GameID)
	}
	if panelID != id {
		return fmt.Errorf("settlement gameId mismatch or field unavailable; no settlement saved")
	}
	if e = save("settlement.json", panel); e != nil {
		return e
	}
	fmt.Println("Settlement saved. Raw samples are not uploaded automatically.")
	return nil
}
