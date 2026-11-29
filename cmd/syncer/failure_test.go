package main

import (
	"context"
	"errors"
	"lol.local/arena/internal/gameclient"
	"lol.local/arena/internal/syncer"
	"testing"
)

func TestFailureCodeUsesHTTPStatusWithoutGuessingIdentity(t *testing.T) {
	if got := failureCode(gameclient.ErrIdentity); got != "game_unavailable" {
		t.Errorf("logged-out game client: %s", got)
	}
	for _, tc := range []struct {
		status int
		want   string
	}{{400, "invalid_data"}, {413, "invalid_data"}, {401, "auth_expired"}, {403, "auth_expired"}, {410, "auth_expired"}, {429, "rate_limited"}, {502, "server_busy"}, {503, "server_busy"}, {504, "server_busy"}, {409, "conflict"}} {
		if got := failureCode(&syncer.APIError{Status: tc.status}); got != tc.want {
			t.Errorf("status %d: %s, want %s", tc.status, got, tc.want)
		}
	}
	if got := failureCode(context.Canceled); got != "cancelled" {
		t.Fatal(got)
	}
	if got := failureCode(errors.New("游戏编号无效")); got != "invalid_data" {
		t.Fatal(got)
	}
}

func TestFailureCodeSeparatesBrokenResponsesFromInvalidRecords(t *testing.T) {
	for _, message := range []string{"网站响应不完整", "读取游戏服务响应失败，请重试", "读取客户端响应失败，请重试"} {
		if got := failureCode(errors.New(message)); got != "network_error" {
			t.Errorf("interrupted response %q: got %s", message, got)
		}
	}
	for _, message := range []string{"网站差量响应与请求范围不一致", "网站上传响应重复", "网站上传响应无效", "网站差量响应缺少有效列表", "网站响应格式无效"} {
		if got := failureCode(errors.New(message)); got != "invalid_data" {
			t.Errorf("invalid response %q: got %s", message, got)
		}
	}
}
