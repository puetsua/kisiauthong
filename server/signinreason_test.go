// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"strings"
	"testing"
)

// Every refusal on the sign-in screens carries a reason the web UI translates (issue #194);
// the English error text stays for API clients.
func TestSignInRefusalsCarryAReason(t *testing.T) {
	t.Setenv("KISIAUTHONG_ORIGIN", "http://localhost:8080") // passkeys need a host name
	srv, s := testServer(t)
	c := newClient(t, srv)
	check := func(what, method, path string, body interface{}, wantCode int, wantReason string) {
		t.Helper()
		var e map[string]string
		if code := c.do(method, path, body, &e); code != wantCode || e["reason"] != wantReason || e["error"] == "" {
			t.Fatalf("%s: %d %v, want %d with reason %s", what, code, e, wantCode, wantReason)
		}
	}
	// the first user's setup
	check("short username", "POST", "/api/auth/setup", map[string]string{"username": "al", "password": "correct horse"}, 400, reasonBadUsername)
	check("short password", "POST", "/api/auth/setup", map[string]string{"username": "alice", "password": "short"}, 400, reasonBadPassword)
	check("long display name", "POST", "/api/auth/setup", map[string]string{"username": "alice", "password": "correct horse", "displayName": strings.Repeat("x", 61)}, 400, reasonLongDisplayName)
	addTestUser(t, s, "alice", false)
	check("second setup", "POST", "/api/auth/setup", map[string]string{"username": "mallory", "password": "correct horse"}, 409, reasonAlreadySetUp)

	// the two-step code
	var uid string
	if err := s.db.QueryRow(`SELECT id FROM users WHERE username='alice'`).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`UPDATE users SET totp_secret=?, totp_enabled=1, totp_last_step=0, recovery_codes='[]' WHERE id=?`, newTOTPSecret(), uid); err != nil {
		t.Fatal(err)
	}
	check("wrong code", "POST", "/api/auth/totp", map[string]string{"ticket": newTicket(uid), "code": "000000"}, 401, reasonWrongCode)
	check("expired ticket", "POST", "/api/auth/totp", map[string]string{"ticket": "no-such-ticket", "code": "000000"}, 401, reasonSigninExpired)

	// passkeys
	check("expired passkey sign-in", "POST", "/api/auth/passkey?token=no-such-token", map[string]string{}, 400, reasonPasskeyExpired)
	var begin ceremonyReply
	if code := c.do("POST", "/api/auth/passkey", map[string]string{}, &begin); code != 200 || begin.Token == "" {
		t.Fatalf("begin passkey sign-in: %d", code)
	}
	check("unknown passkey", "POST", "/api/auth/passkey?token="+begin.Token, map[string]string{"id": "x", "type": "public-key"}, 401, reasonUnknownPasskey)

	// the password, until there were too many tries
	signinFailures.reset("127.0.0.1")
	check("wrong password", "POST", "/api/auth/login", map[string]string{"username": "alice", "password": "wrong horse"}, 401, reasonWrongCredentials)
	check("unknown user", "POST", "/api/auth/login", map[string]string{"username": "nobody", "password": "correct horse"}, 401, reasonWrongCredentials)
	for i := 0; i < failLimit; i++ {
		c.do("POST", "/api/auth/login", map[string]string{"username": "alice", "password": "guess"}, nil)
	}
	check("too many tries", "POST", "/api/auth/login", map[string]string{"username": "alice", "password": "correct horse"}, 429, reasonTooManyTries)
	check("too many tries, passkey", "POST", "/api/auth/passkey?token=no-such-token", map[string]string{}, 429, reasonTooManyTries)
	signinFailures.reset("127.0.0.1")
}

// Adding a user and changing a password or a display name answer their refusals with a reason too, so the
// toasts in Settings are in the user's language (issue #206).
func TestAccountRefusalsCarryAReason(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	if _, err := s.db.Exec(`UPDATE users SET is_admin=1 WHERE id='usr-alice'`); err != nil {
		t.Fatal(err)
	}
	addTestUser(t, s, "bob", false)
	c := newClient(t, srv)
	signedIn(t, c, "alice")
	check := func(what, method, path string, body interface{}, wantCode int, wantReason string) {
		t.Helper()
		var e map[string]string
		if code := c.do(method, path, body, &e); code != wantCode || e["reason"] != wantReason || e["error"] == "" {
			t.Fatalf("%s: %d %v, want %d with reason %s", what, code, e, wantCode, wantReason)
		}
	}
	// adding a user
	check("taken username", "POST", "/api/users", map[string]string{"username": "Bob", "password": "correct horse"}, 409, reasonUsernameTaken)
	check("short username", "POST", "/api/users", map[string]string{"username": "al", "password": "correct horse"}, 400, reasonBadUsername)
	check("short password", "POST", "/api/users", map[string]string{"username": "carol", "password": "short"}, 400, reasonBadPassword)
	check("long display name", "POST", "/api/users", map[string]string{"username": "carol", "password": "correct horse", "displayName": strings.Repeat("x", 61)}, 400, reasonLongDisplayName)
	// an administrator setting someone's password or display name
	check("short reset password", "PUT", "/api/users/usr-bob", map[string]string{"password": "short"}, 400, reasonBadPassword)
	check("long display name for a user", "PUT", "/api/users/usr-bob", map[string]string{"displayName": strings.Repeat("x", 61)}, 400, reasonLongDisplayName)
	// the user's own password and display name
	check("long own display name", "PUT", "/api/me", map[string]string{"displayName": strings.Repeat("x", 61)}, 400, reasonLongDisplayName)
	check("wrong current password", "POST", "/api/me/password", map[string]string{"current": "wrong horse", "new": "correct battery"}, 403, reasonWrongCurrentPw)
	check("short new password", "POST", "/api/me/password", map[string]string{"current": "correct horse", "new": "short"}, 400, reasonBadPassword)
}
