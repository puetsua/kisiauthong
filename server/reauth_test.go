// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"database/sql"
	"path/filepath"
	"testing"
	"time"
)

// The recently-confirmed window (issue #123): turning on two-step verification,
// adding a passkey and creating an API key need the password confirmed on that
// session in the last confirmWindow.

// moveClock sets the confirmed window's clock to now+d for the rest of the test.
// It takes store.mu, which every reader of the clock holds.
func moveClock(t *testing.T, s *Store, d time.Duration) {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	prev := confirmClock
	confirmClock = func() time.Time { return time.Now().Add(d) }
	t.Cleanup(func() { s.mu.Lock(); confirmClock = prev; s.mu.Unlock() })
}

type refusal struct {
	Error  string `json:"error"`
	Reason string `json:"reason"`
}

// guarded are the three actions; each runs once and reports its status and refusal.
var guarded = []struct {
	name string
	do   func(c *client) (int, refusal)
	made func(t *testing.T, s *Store, uid string) bool // whether it left anything behind
}{
	{"totp setup", func(c *client) (int, refusal) {
		var r refusal
		return c.do("POST", "/api/me/totp/setup", nil, &r), r
	}, func(t *testing.T, s *Store, uid string) bool {
		var secret string
		_ = s.db.QueryRow(`SELECT totp_secret FROM users WHERE id=?`, uid).Scan(&secret)
		return secret != ""
	}},
	{"passkey begin", func(c *client) (int, refusal) {
		var r refusal
		return c.do("POST", "/api/me/passkeys", nil, &r), r
	}, func(t *testing.T, s *Store, uid string) bool {
		ceremonies.Lock()
		defer ceremonies.Unlock()
		for _, c := range ceremonies.m {
			if c.uid == uid {
				return true
			}
		}
		return false
	}},
	{"API key", func(c *client) (int, refusal) {
		var r refusal
		return c.do("POST", "/api/me/keys", map[string]interface{}{"name": "Script", "scopes": []string{ScopeRead}}, &r), r
	}, func(t *testing.T, s *Store, uid string) bool {
		var n int
		_ = s.db.QueryRow(`SELECT count(*) FROM api_keys WHERE user_id=?`, uid).Scan(&n)
		return n > 0
	}},
}

func confirm(c *client, password string) int {
	return c.do("POST", "/api/me/confirm", map[string]string{"password": password}, nil)
}

func TestConfirmWindowGuardsEachAction(t *testing.T) {
	t.Setenv("KISIAUTHONG_ORIGIN", "http://localhost:8080") // passkeys need a host name
	for _, g := range guarded {
		t.Run(g.name, func(t *testing.T) {
			srv, s := testServer(t)
			addTestUser(t, s, "alice", false)
			ceremonies.Lock()
			ceremonies.m = map[string]ceremony{}
			ceremonies.Unlock()
			c := newClient(t, srv)
			signedIn(t, c, "alice")
			moveClock(t, s, confirmWindow+time.Minute) // the sign-in's window has passed

			code, r := g.do(c)
			if code != 403 || r.Reason != reasonConfirmPassword || r.Error == "" {
				t.Fatalf("past the window: %d %+v", code, r)
			}
			if g.made(t, s, "usr-alice") {
				t.Fatalf("a refused request left something behind")
			}
			if code := confirm(c, "correct horse"); code != 200 {
				t.Fatalf("confirm: %d", code)
			}
			if code, r := g.do(c); code != 200 && code != 201 {
				t.Fatalf("after confirming: %d %+v", code, r)
			}
			if !g.made(t, s, "usr-alice") {
				t.Fatalf("nothing was made after confirming")
			}
		})
	}
}

func TestSignInWithPasswordOpensTheWindow(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	if code, r := guarded[2].do(c); code != 201 {
		t.Fatalf("right after signing in: %d %+v", code, r)
	}
	// still open just inside the window, closed just past it: fixed, not extended by use
	moveClock(t, s, confirmWindow-time.Minute)
	if code, _ := guarded[2].do(c); code != 201 {
		t.Fatalf("inside the window: %d", code)
	}
	moveClock(t, s, confirmWindow+time.Second)
	if code, r := guarded[2].do(c); code != 403 || r.Reason != reasonConfirmPassword {
		t.Fatalf("the window was extended by use: %d %+v", code, r)
	}
}

func TestConfirmWrongPassword(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	moveClock(t, s, confirmWindow+time.Minute)
	if code := confirm(c, "wrong horse"); code != 403 {
		t.Fatalf("wrong password: %d", code)
	}
	if code, _ := guarded[2].do(c); code != 403 {
		t.Fatalf("a wrong password opened the window: %d", code)
	}
	if code := c.do("POST", "/api/me/confirm", map[string]string{}, nil); code != 400 {
		t.Fatalf("no password: %d", code)
	}
	// wrong passwords count toward the sign-in throttling
	for i := 1; i < failLimit; i++ {
		confirm(c, "guess")
	}
	if code := confirm(c, "correct horse"); code != 429 {
		t.Fatalf("after %d wrong passwords: %d", failLimit, code)
	}
	if code := newClient(t, srv).do("POST", "/api/auth/login", map[string]string{"username": "alice", "password": "correct horse"}, nil); code != 429 {
		t.Fatalf("sign-in from the same address after %d wrong confirmations: %d", failLimit, code)
	}
}

func TestConfirmWindowIsPerSession(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	a, b := newClient(t, srv), newClient(t, srv)
	signedIn(t, a, "alice")
	signedIn(t, b, "alice")
	moveClock(t, s, confirmWindow+time.Minute)
	if code := confirm(a, "correct horse"); code != 200 {
		t.Fatalf("confirm on A: %d", code)
	}
	if code, _ := guarded[2].do(a); code != 201 {
		t.Fatalf("A: %d", code)
	}
	if code, r := guarded[2].do(b); code != 403 || r.Reason != reasonConfirmPassword {
		t.Fatalf("B inherited A's window: %d %+v", code, r)
	}
}

func TestAPIKeysCannotDoTheGuardedActions(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	k := createKey(t, c, "Everything", allScopes...)
	bearer := []string{"Authorization", "Bearer " + k.Key}
	anon := newClient(t, srv)
	if code := anon.do("POST", "/api/me/confirm", map[string]string{"password": "correct horse"}, nil, bearer...); code != 401 {
		t.Fatalf("a key confirmed the password: %d", code)
	}
	// alone, and beside the session cookie of a confirmed session
	for _, who := range []*client{anon, c} {
		for _, path := range []string{"/api/me/totp/setup", "/api/me/passkeys", "/api/me/keys"} {
			if code := who.do("POST", path, map[string]interface{}{"name": "More", "scopes": []string{ScopeRead}}, nil, bearer...); code != 401 {
				t.Errorf("POST %s with a key: %d", path, code)
			}
		}
	}
}

func TestPasswordChangeAndSignOutAndTheWindow(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	moveClock(t, s, confirmWindow+time.Minute)
	// changing the password types the current one: this session is confirmed again
	if code := c.do("POST", "/api/me/password", map[string]string{"current": "correct horse", "new": "battery staple"}, nil); code != 200 {
		t.Fatalf("change: %d", code)
	}
	if code, _ := guarded[2].do(c); code != 201 {
		t.Fatalf("after changing the password: %d", code)
	}
	// signing out drops the session and its window with it
	var n int
	_ = s.db.QueryRow(`SELECT count(*) FROM sessions WHERE confirmed_at IS NOT NULL`).Scan(&n)
	if n != 1 {
		t.Fatalf("confirmed sessions: %d", n)
	}
	c.do("POST", "/api/auth/logout", nil, nil)
	_ = s.db.QueryRow(`SELECT count(*) FROM sessions`).Scan(&n)
	if n != 0 {
		t.Fatalf("sessions after signing out: %d", n)
	}
}

// Migration 22 adds confirmed_at to a production database's sessions: the existing
// sessions stay signed in with NULL there and ask for the password once.
func TestMigrationSessionConfirmedAt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`ALTER TABLE sessions DROP COLUMN confirmed_at`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`INSERT INTO users(id,username,password_hash,created_at) VALUES('usr-old','old',?,'2026-01-01T00:00:00Z')`, testPasswordHash); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES('h','usr-old','2026-01-01T00:00:00Z','2099-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`PRAGMA user_version = 21`); err != nil {
		t.Fatal(err)
	}
	s.db.Close()

	s, err = openStore(path)
	if err != nil {
		t.Fatalf("migrate: %v", err)
	}
	defer s.db.Close()
	var at sql.NullString
	if err := s.db.QueryRow(`SELECT confirmed_at FROM sessions WHERE token_hash='h'`).Scan(&at); err != nil || at.Valid {
		t.Fatalf("the old session: %v %+v", err, at)
	}
	// and it is idempotent: a database that already has the column is left alone
	tx, _ := s.db.Begin()
	defer tx.Rollback()
	if err := migrateSessionConfirmedAt(tx); err != nil {
		t.Fatalf("second run: %v", err)
	}
}
