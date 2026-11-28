package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	data "github.com/1258224776/haidou-data"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"time"
)

func main() {
	if e := run(os.Args[1:]); e != nil {
		fmt.Fprintln(os.Stderr, "haidou-data:", e)
		os.Exit(1)
	}
}
func run(args []string) error {
	if len(args) > 0 && args[0] == "history" {
		return history(args[1:])
	}
	if len(args) > 0 && args[0] == "announcements" {
		return announcements(args[1:])
	}
	if len(args) == 0 || args[0] != "update" {
		return fmt.Errorf("usage: haidou-data update -out DIRECTORY [-min-patch 15.21] [-aramhex] | history -out DIRECTORY | announcements -out DIRECTORY [-full]")
	}
	c := data.DefaultConfig()
	fs := flag.NewFlagSet("update", flag.ContinueOnError)
	out := fs.String("out", "data-catalog", "snapshot output directory")
	fs.StringVar(&c.MinPatch, "min-patch", c.MinPatch, "oldest patch notes to fetch")
	fs.IntVar(&c.Concurrency, "concurrency", c.Concurrency, "concurrent requests (1..8)")
	fs.BoolVar(&c.AramHex, "aramhex", false, "include AramHex CC BY-NC 4.0 data")
	heroList := fs.String("heroes", "", "optional comma-separated champion subset; empty fetches all")
	deadline := fs.Duration("deadline", 20*time.Minute, "overall update deadline")
	fs.DurationVar(&c.Fetcher.Timeout, "request-timeout", 25*time.Second, "per-request timeout")
	fs.DurationVar(&c.Fetcher.MinInterval, "interval", 200*time.Millisecond, "minimum delay between request starts")
	if e := fs.Parse(args[1:]); e != nil {
		return e
	}
	if fs.NArg() != 0 || *deadline <= 0 || *deadline > time.Hour || c.Fetcher.MinInterval < 100*time.Millisecond {
		return fmt.Errorf("invalid arguments: deadline must be 0..1h, interval >=100ms")
	}
	if *heroList != "" {
		for _, s := range strings.Split(*heroList, ",") {
			id, e := strconv.Atoi(s)
			if e != nil || id <= 0 {
				return fmt.Errorf("invalid champion ID %q", s)
			}
			c.HeroIDs = append(c.HeroIDs, id)
		}
	}
	c.Progress = func(s string) { fmt.Fprintln(os.Stderr, s) }
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, *deadline)
	defer cancel()
	idx, e := data.Refresh(ctx, *out, func(ctx context.Context) (*data.Bundle, error) { return data.BuildBundle(ctx, c) })
	if e != nil {
		return e
	}
	return json.NewEncoder(os.Stdout).Encode(idx)
}

func history(args []string) error {
	f := data.NewFetcher()
	fs := flag.NewFlagSet("history", flag.ContinueOnError)
	out := fs.String("out", "data-catalog/history", "community history directory (separate from current snapshots)")
	deadline := fs.Duration("deadline", 15*time.Minute, "overall history deadline")
	fs.DurationVar(&f.Timeout, "request-timeout", 90*time.Second, "per-request timeout")
	fs.DurationVar(&f.MinInterval, "interval", 500*time.Millisecond, "minimum request interval")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 0 || *deadline <= 0 || *deadline > time.Hour || f.MinInterval < 100*time.Millisecond {
		return fmt.Errorf("invalid history arguments")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, *deadline)
	defer cancel()
	idx, err := data.RefreshHistory(ctx, *out, f, func(s string) { fmt.Fprintln(os.Stderr, s) })
	if err != nil {
		return err
	}
	fmt.Printf("%d verified historical versions saved to %s\n", len(idx.Snapshots), *out)
	return nil
}

func announcements(args []string) error {
	c := data.DefaultConfig()
	fs := flag.NewFlagSet("announcements", flag.ContinueOnError)
	out := fs.String("out", "data-catalog/announcements", "announcement archive directory")
	full := fs.Bool("full", false, "reconcile all news pages and refresh historical version records")
	deadline := fs.Duration("deadline", 30*time.Minute, "overall deadline")
	fs.IntVar(&c.Concurrency, "concurrency", 3, "concurrent requests (1..8)")
	fs.DurationVar(&c.Fetcher.Timeout, "request-timeout", 25*time.Second, "per-request timeout")
	fs.DurationVar(&c.Fetcher.MinInterval, "interval", 200*time.Millisecond, "minimum delay between requests")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 0 || *deadline <= 0 || *deadline > 2*time.Hour || c.Fetcher.MinInterval < 100*time.Millisecond {
		return fmt.Errorf("invalid announcement arguments")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, *deadline)
	defer cancel()
	c.Progress = func(s string) { fmt.Fprintln(os.Stderr, s) }
	idx, err := data.RefreshAnnouncements(ctx, *out, c, *full)
	if err != nil {
		return err
	}
	fmt.Printf("%s checked %d announcements, %d champion histories, content updated %s\n", idx.CheckedAt, len(idx.Notices), len(idx.Champions), idx.UpdatedAt)
	return nil
}
