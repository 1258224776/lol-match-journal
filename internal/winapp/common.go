// Package winapp provides the native desktop integration for the on-demand helper.
package winapp

import (
	"errors"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"lol.local/arena/internal/capture"
)

type Candidate struct {
	PID        uint32
	Executable string
	Auth       capture.Auth
}

const protocolKey = `Software\Classes\haidou`
const ownerValue = "HextechDataOwner"
const ownerID = "HextechData.OnDemandSync.v1"
const pipePrefix = `\\.\pipe\haidou-sync-`

func allowedBrowserURL(address string) bool {
	u, err := url.Parse(address)
	if err != nil || u.Host == "" || u.User != nil || u.Opaque != "" || strings.ContainsAny(address, "\\\r\n\x00") {
		return false
	}
	if u.Scheme == "https" {
		return true
	}
	// Explicit local acceptance-test origin; no credentials, redirect target,
	// query, fragment, alternate port, or non-root endpoint is accepted.
	return u.Scheme == "http" && u.Host == "127.0.0.1:18080" && (u.Path == "" || u.Path == "/") && u.RawPath == "" && u.RawQuery == "" && !u.ForceQuery && u.Fragment == ""
}

var helperPipeRE = regexp.MustCompile(`^\\\\\.\\pipe\\haidou-sync-([1-9][0-9]{0,9})-([a-f0-9]{48})$`)

func validAuth(a capture.Auth) bool {
	if a.Port < 1 || a.Port > 65535 || len(a.Password) == 0 || len(a.Password) > 512 {
		return false
	}
	for _, c := range a.Password {
		if c <= 32 || c > 126 || c == ':' {
			return false
		}
	}
	return true
}

func parseLCUArgs(args []string) (capture.Auth, error) {
	var a capture.Auth
	var portSeen, tokenSeen bool
	for _, arg := range args {
		if value, ok := strings.CutPrefix(arg, "--app-port="); ok {
			if portSeen {
				return capture.Auth{}, errors.New("duplicate LCU port argument")
			}
			portSeen = true
			a.Port, _ = strconv.Atoi(value)
		}
		if value, ok := strings.CutPrefix(arg, "--remoting-auth-token="); ok {
			if tokenSeen {
				return capture.Auth{}, errors.New("duplicate LCU authentication argument")
			}
			tokenSeen, a.Password = true, value
		}
	}
	if !portSeen || !tokenSeen || !validAuth(a) {
		return capture.Auth{}, errors.New("client authentication arguments are missing or invalid")
	}
	return a, nil
}

func parseLockfile(value string) (capture.Auth, error) {
	parts := strings.Split(strings.TrimSpace(value), ":")
	if len(parts) != 5 || parts[0] != "LeagueClient" {
		return capture.Auth{}, errors.New("invalid client lockfile")
	}
	pid, err := strconv.ParseUint(parts[1], 10, 32)
	if err != nil || pid == 0 {
		return capture.Auth{}, errors.New("invalid client lockfile")
	}
	a, err := capture.ParseLockfile(value)
	if err != nil || !validAuth(a) {
		return capture.Auth{}, errors.New("invalid client lockfile")
	}
	return a, nil
}

func registrationCommand(exe string) (string, error) {
	if len(exe) < 7 || !((exe[0] >= 'A' && exe[0] <= 'Z') || (exe[0] >= 'a' && exe[0] <= 'z')) || exe[1:3] != `:\` || !strings.HasSuffix(strings.ToLower(exe), ".exe") || strings.ContainsAny(exe, "\"\x00\r\n") {
		return "", errors.New("invalid installation path")
	}
	for _, component := range strings.Split(exe[3:], `\`) {
		if component == ".." || component == "." || component == "" {
			return "", errors.New("invalid installation path")
		}
	}
	return `"` + exe + `" --uri "%1"`, nil
}

func parseHelperArgs(args []string) (uint32, []uint32, error) {
	bad := errors.New("invalid credential helper request")
	if len(args) != 3 || args[0] != "--credential-helper" {
		return 0, nil, bad
	}
	m := helperPipeRE.FindStringSubmatch(args[1])
	if len(m) != 3 {
		return 0, nil, bad
	}
	parent, err := strconv.ParseUint(m[1], 10, 32)
	if err != nil || parent == 0 {
		return 0, nil, bad
	}
	parts := strings.Split(args[2], ",")
	if len(parts) < 1 || len(parts) > 16 {
		return 0, nil, bad
	}
	seen := make(map[uint32]bool)
	var pids []uint32
	for _, part := range parts {
		pid, err := strconv.ParseUint(part, 10, 32)
		if err != nil || pid == 0 || seen[uint32(pid)] {
			return 0, nil, bad
		}
		seen[uint32(pid)] = true
		pids = append(pids, uint32(pid))
	}
	return uint32(parent), pids, nil
}
