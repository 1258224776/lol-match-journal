// collector is now a one-shot, local-only historical API probe.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"time"

	"lol.local/arena/internal/capture"
	"lol.local/arena/internal/probe"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
func run() error {
	lock := flag.String("lockfile", "", "path to a nonempty LCU lockfile")
	stdin := flag.Bool("auth-stdin", false, "read lockfile-format credentials from stdin; never pass credentials in command arguments")
	out := flag.String("out", "samples/private", "private local sample directory")
	pages := flag.Int("pages", 5, "maximum history pages (1..20)")
	details := flag.Int("details", 5, "maximum detail requests (0..20)")
	flag.Parse()
	if flag.NArg() != 0 || (*lock != "") == *stdin {
		return errors.New("choose exactly one of -lockfile or -auth-stdin")
	}
	if *pages < 1 || *pages > 20 || *details < 0 || *details > 20 {
		return errors.New("pages must be 1..20; details must be 0..20")
	}
	var b []byte
	var err error
	if *stdin {
		b, err = io.ReadAll(io.LimitReader(os.Stdin, 4097))
	} else {
		b, err = os.ReadFile(*lock)
	}
	if err != nil {
		return errors.New("cannot read LCU credentials")
	}
	if len(b) > 4096 {
		return errors.New("LCU credentials input too large")
	}
	auth, err := capture.ParseLockfile(string(b))
	clear(b)
	if err != nil {
		return errors.New("LCU lockfile is empty or invalid; use scripts/probe-lcu.ps1 for process-argument discovery")
	}
	if err = os.MkdirAll(*out, 0700); err != nil {
		return err
	}
	dir, err := os.MkdirTemp(*out, "history-"+time.Now().UTC().Format("20060102T150405Z")+"-")
	if err != nil {
		return err
	}
	sig, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(sig, 3*time.Minute)
	defer cancel()
	client := capture.Client()
	defer client.CloseIdleConnections()
	get := func(ctx context.Context, path string, q url.Values) ([]byte, error) {
		timer := time.NewTimer(150 * time.Millisecond)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-timer.C:
		}
		return capture.GetQuery(ctx, client, auth.Port, path, q, auth.Password)
	}
	save := func(name string, data []byte) error { return os.WriteFile(filepath.Join(dir, name), data, 0600) }
	report, probeErr := probe.Run(ctx, get, save, probe.Options{MaxPages: *pages, PageSize: 20, MaxDetails: *details})
	if probeErr != nil {
		report.StopReason = "error"
		report.Warnings = append(report.Warnings, probeErr.Error())
	}
	data, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		return err
	}
	if err = save("report.json", data); err != nil {
		return err
	}
	fmt.Println("Private samples:", dir)
	fmt.Printf("Pages: %d; unique games: %d; details saved: %d; stop: %s\n", report.Pages, report.UniqueGames, report.Details, report.StopReason)
	fmt.Println("No upload. No live API polling. Report counts are observations, not the server's retention guarantee.")
	return probeErr
}
