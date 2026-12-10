package main

import (
	"context"
	"flag"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"log/slog"
	"lol.local/arena/internal/backend"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}
func secret(name string) (string, error) {
	b, e := os.ReadFile(env(name, "/run/secrets/"+strings.ToLower(strings.TrimSuffix(name, "_FILE"))))
	if e != nil {
		return "", fmt.Errorf("read %s: %w", name, e)
	}
	s := strings.TrimSpace(string(b))
	if len(s) < 32 {
		return "", fmt.Errorf("%s must have at least 32 characters", name)
	}
	return s, nil
}
func envInt(name string, fallback, minVal, maxVal int) int {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < minVal || v > maxVal {
		return fallback
	}
	return v
}
func main() {
	health := flag.Bool("healthcheck", false, "check local readiness")
	archiveBackfill := flag.Bool("archive-backfill", false, "losslessly backfill match_payload_archive and clear legacy TOAST payloads")
	flag.Parse()
	if *health {
		c := http.Client{Timeout: 4 * time.Second}
		r, e := c.Get("http://127.0.0.1:8080/readyz")
		if e != nil {
			os.Exit(1)
		}
		defer r.Body.Close()
		if r.StatusCode != 200 {
			os.Exit(1)
		}
		return
	}
	if *archiveBackfill {
		if e := runArchiveBackfill(); e != nil {
			slog.Error("archive backfill failed", "error", e)
			os.Exit(1)
		}
		return
	}
	if e := run(); e != nil {
		slog.Error("server stopped", "error", e)
		os.Exit(1)
	}
}
func runArchiveBackfill() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	password, e := secret("POSTGRES_APP_FILE")
	if e != nil {
		return e
	}
	cfg, e := pgxpool.ParseConfig("host=postgres user=lol_app dbname=lol sslmode=disable")
	if e != nil {
		return e
	}
	cfg.ConnConfig.Host = env("DATABASE_HOST", "postgres")
	cfg.ConnConfig.Database = env("DATABASE_NAME", "lol")
	cfg.ConnConfig.Password = password
	cfg.MaxConns = 4
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "180000"
	db, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		return e
	}
	defer db.Close()
	repo := &backend.Store{Pool: db}
	if e = repo.Migrate(ctx); e != nil {
		return e
	}
	archived, rawBytes, gzBytes, e := repo.BackfillPayloadArchive(ctx, true)
	if e != nil {
		return e
	}
	slog.Info("archive backfill completed", "matches", archived, "raw_bytes", rawBytes, "gzip_bytes", gzBytes)
	return nil
}
func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	password, e := secret("POSTGRES_APP_FILE")
	if e != nil {
		return e
	}
	token, e := secret("API_TOKEN_FILE")
	if e != nil {
		return e
	}
	redisPassword, e := secret("REDIS_PASSWORD_FILE")
	if e != nil {
		return e
	}
	cfg, e := pgxpool.ParseConfig("host=postgres user=lol_app dbname=lol sslmode=disable")
	if e != nil {
		return e
	}
	cfg.ConnConfig.Host = env("DATABASE_HOST", "postgres")
	cfg.ConnConfig.Database = env("DATABASE_NAME", "lol")
	cfg.ConnConfig.Password = password
	cfg.MaxConns = int32(envInt("PG_MAX_CONNS", 12, 2, 64))
	cfg.MinConns = int32(envInt("PG_MIN_CONNS", 2, 1, int(cfg.MaxConns)))
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "10000"
	db, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		return e
	}
	defer db.Close()
	cache := redis.NewClient(&redis.Options{
		Addr:         env("REDIS_ADDR", "redis:6379"),
		Password:     redisPassword,
		PoolSize:     envInt("REDIS_POOL_SIZE", 24, 4, 128),
		MinIdleConns: 4,
		DialTimeout:  3 * time.Second,
		ReadTimeout:  3 * time.Second,
		WriteTimeout: 3 * time.Second,
	})
	defer cache.Close()
	ready := func(c context.Context) error {
		if e := db.Ping(c); e != nil {
			return e
		}
		return cache.Ping(c).Err()
	}
	start, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if e = ready(start); e != nil {
		return e
	}
	prefix := "lol:v2:" + cfg.ConnConfig.Database
	accel := backend.NewRedisAccel(cache, prefix)
	telemetry := backend.NewTrafficTelemetry(cache, prefix, db)
	repo := &backend.Store{Pool: db}
	migrationContext, migrationCancel := context.WithTimeout(ctx, 5*time.Minute)
	e = repo.Migrate(migrationContext)
	migrationCancel()
	if e != nil {
		return e
	}
	repo.SetRedisAccel(accel)
	repo.EnableRankingCache()
	secureCookies, e := strconv.ParseBool(env("COOKIE_SECURE", "true"))
	if e != nil {
		return fmt.Errorf("invalid COOKIE_SECURE: %w", e)
	}
	sessions := backend.NewSessions(cache, prefix)
	mailer, e := backend.LoadSMTPMailer(env("SMTP_CONFIG_FILE", "/run/mail/smtp.json"))
	if e != nil {
		return e
	}
	opts := backend.HandlerOptions{
		HashSlots:     envInt("HASH_SLOTS", 4, 1, 16),
		LoginWaiters:  envInt("LOGIN_WAITERS", 40, 5, 200),
		UploadSlots:   envInt("UPLOAD_SLOTS", 8, 1, 32),
		UploadWaiters: envInt("UPLOAD_WAITERS", 200, 10, 500),
		Accel:         accel,
		Telemetry:     telemetry,
	}
	handler, e := backend.WithTrustedProxyClientIP(backend.NewHandlerWithOptions(repo, sessions, token, ready, secureCookies, opts, mailer), env("TRUSTED_PROXY_CIDRS", ""))
	if e != nil {
		return e
	}
	srv := &http.Server{Addr: env("LISTEN_ADDR", ":8080"), Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 25 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
	feedback, e := backend.ConfigureFeedbackMailer(mailer, env("FEEDBACK_EMAIL_TO", ""))
	if e != nil {
		return e
	}
	go repo.RunFeedbackWorker(ctx, feedback)
	go telemetry.RunFlusher(ctx)
	errors := make(chan error, 1)
	go func() { slog.Info("server listening", "address", srv.Addr); errors <- srv.ListenAndServe() }()
	select {
	case e = <-errors:
		if e != http.ErrServerClosed {
			return e
		}
	case <-ctx.Done():
		shutdown, c := context.WithTimeout(context.Background(), 15*time.Second)
		defer c()
		return srv.Shutdown(shutdown)
	}
	return nil
}
