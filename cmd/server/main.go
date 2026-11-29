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
func main() {
	health := flag.Bool("healthcheck", false, "check local readiness")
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
	if e := run(); e != nil {
		slog.Error("server stopped", "error", e)
		os.Exit(1)
	}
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
	cfg.MaxConns = 6
	cfg.MinConns = 1
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "10000"
	db, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		return e
	}
	defer db.Close()
	cache := redis.NewClient(&redis.Options{Addr: env("REDIS_ADDR", "redis:6379"), Password: redisPassword, PoolSize: 4, DialTimeout: 3 * time.Second, ReadTimeout: 3 * time.Second, WriteTimeout: 3 * time.Second})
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
	repo := &backend.Store{Pool: db}
	migrationContext, migrationCancel := context.WithTimeout(ctx, 5*time.Minute)
	e = repo.Migrate(migrationContext)
	migrationCancel()
	if e != nil {
		return e
	}
	repo.EnableRankingCache()
	secureCookies, e := strconv.ParseBool(env("COOKIE_SECURE", "true"))
	if e != nil {
		return fmt.Errorf("invalid COOKIE_SECURE: %w", e)
	}
	sessions := backend.NewSessions(cache, "lol:v2:"+cfg.ConnConfig.Database)
	mailer, e := backend.LoadSMTPMailer(env("SMTP_CONFIG_FILE", "/run/mail/smtp.json"))
	if e != nil {
		return e
	}
	handler, e := backend.WithTrustedProxyClientIP(backend.NewHandler(repo, sessions, token, ready, secureCookies, mailer), env("TRUSTED_PROXY_CIDRS", ""))
	if e != nil {
		return e
	}
	srv := &http.Server{Addr: env("LISTEN_ADDR", ":8080"), Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
	feedback, e := backend.ConfigureFeedbackMailer(mailer, env("FEEDBACK_EMAIL_TO", ""))
	if e != nil {
		return e
	}
	go repo.RunFeedbackWorker(ctx, feedback)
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
