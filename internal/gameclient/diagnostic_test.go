package gameclient

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestDiagnosticPageLargerCountsRemainBoundedAndDoNotRetry(t *testing.T) {
	c, _ := newFixtureClient(t)
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Query().Get("count") != "100" || r.URL.Query().Get("tag") != "q_2400" {
			t.Fatal("diagnostic pagination changed")
		}
		return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader("private response")), Header: make(http.Header)}, nil
	})
	for _, count := range []int{0, 101} {
		if _, _, err := c.DiagnosticPage(context.Background(), fixtureIdentity, 0, count); err == nil {
			t.Fatal("unbounded diagnostic count")
		}
	}
	if _, err := c.Page(context.Background(), fixtureIdentity, 0, 201, 2400); err == nil {
		t.Fatal("ordinary page limit changed")
	}
	_, report, err := c.DiagnosticPage(context.Background(), fixtureIdentity, 0, 100)
	if err == nil || calls != 1 || report.HTTPStatus != 429 || report.PayloadBytes != 0 {
		t.Fatal("diagnostic did not stop at first HTTP failure", calls, report)
	}
}

func TestDiagnosticPageMeasuresBoundedResponseAndRejectsAccountSwitch(t *testing.T) {
	for _, changed := range []bool{false, true} {
		c, f := newFixtureClient(t)
		payload := fixturePage(t, fixtureGame())
		c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if changed {
				f.owner.Store("changed-owner")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(payload))), Header: make(http.Header)}, nil
		})
		page, report, err := c.DiagnosticPage(context.Background(), fixtureIdentity, 0, 50)
		if changed {
			if !errors.Is(err, ErrIdentityChanged) || len(page.Games) != 0 {
				t.Fatal("diagnostic accepted switched account")
			}
		} else if err != nil || page.RawCount != 1 || report.PayloadBytes != len(payload) || report.HTTPStatus != 200 {
			t.Fatal("diagnostic response not measured", report, err)
		}
	}
}
