// SPDX-License-Identifier: AGPL-3.0-or-later
package main

import (
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

type newKey struct {
	Key    string
	APIKey APIKey
}

func createKey(t *testing.T, c *client, name string, scopes ...string) newKey {
	t.Helper()
	var k newKey
	if code := c.do("POST", "/api/me/keys", map[string]interface{}{"name": name, "scopes": scopes}, &k); code != 201 || !strings.HasPrefix(k.Key, "kst_") {
		t.Fatalf("create key %s: %d %+v", name, code, k)
	}
	return k
}

func TestAPIKeys(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	addTestUser(t, s, "bob", false)
	alice, bob := newClient(t, srv), newClient(t, srv)
	signedIn(t, alice, "alice")
	signedIn(t, bob, "bob")
	reader := createKey(t, alice, "Read only", ScopeRead)
	writer := createKey(t, alice, "Agent", ScopeRead, ScopeTransactions)
	bobKey := createKey(t, bob, "Bob's script", ScopeRead)
	anon := newClient(t, srv) // no cookies: only the key speaks
	bearer := func(k newKey) []string { return []string{"Authorization", "Bearer " + k.Key} }

	// read with a key
	var st struct{ Transactions []map[string]interface{} }
	if code := anon.do("GET", "/api/state", nil, &st, bearer(reader)...); code != 200 || len(st.Transactions) < 50 {
		t.Fatalf("read with key: %d %d", code, len(st.Transactions))
	}
	// a read-only key cannot write
	txn := map[string]interface{}{"type": "expense", "accountId": "acc-b", "amountMinor": 4500, "currency": "TWD", "date": "2026-11-15", "note": "From the agent"}
	if code := anon.do("POST", "/api/transactions", txn, nil, bearer(reader)...); code != 403 {
		t.Fatalf("read-only key wrote: %d", code)
	}
	// the writer can add transactions, but not accounts or settings
	if code := anon.do("POST", "/api/transactions", txn, nil, bearer(writer)...); code != 201 {
		t.Fatalf("writer key: %d", code)
	}
	if code := anon.do("POST", "/api/accounts", map[string]string{"name": "x", "currency": "TWD"}, nil, bearer(writer)...); code != 403 {
		t.Fatalf("accounts without the scope: %d", code)
	}
	if code := anon.do("PUT", "/api/settings", map[string]interface{}{"general": map[string]string{"defaultCurrency": "USD"}}, nil, bearer(writer)...); code != 403 {
		t.Fatalf("settings without the scope: %d", code)
	}
	// keys never manage keys, users or sign-in methods
	for _, path := range []string{"/api/me/keys", "/api/me", "/api/users", "/api/me/passkeys"} {
		if code := anon.do("GET", path, nil, nil, bearer(writer)...); code != 401 {
			t.Errorf("%s with a key: %d", path, code)
		}
	}
	// a key acts for its own user only
	var bs struct{ Transactions []map[string]interface{} }
	anon.do("GET", "/api/state", nil, &bs, bearer(bobKey)...)
	if len(bs.Transactions) != 0 {
		t.Fatalf("bob's key saw other books")
	}
	// the key itself is never listed again
	var list []APIKey
	if alice.do("GET", "/api/me/keys", nil, &list); len(list) != 2 || list[0].Hint == "" || strings.Contains(list[0].Hint, writer.Key[8:20]) {
		t.Fatalf("list: %+v", list)
	}
	// revoked: refused at once
	if code := alice.do("DELETE", "/api/me/keys/"+reader.APIKey.ID, nil, nil); code != 200 {
		t.Fatalf("revoke: %d", code)
	}
	if code := anon.do("GET", "/api/state", nil, nil, bearer(reader)...); code != 401 {
		t.Fatalf("revoked key: %d", code)
	}
	if code := bob.do("DELETE", "/api/me/keys/"+writer.APIKey.ID, nil, nil); code != 404 {
		t.Fatalf("bob revoked alice's key: %d", code)
	}
	// expired: refused
	if _, err := s.db.Exec(`UPDATE api_keys SET expires_at='2000-01-01T00:00:00Z' WHERE id=?`, writer.APIKey.ID); err != nil {
		t.Fatal(err)
	}
	if code := anon.do("GET", "/api/state", nil, nil, bearer(writer)...); code != 401 {
		t.Fatalf("expired key: %d", code)
	}
	// nonsense
	if code := anon.do("GET", "/api/state", nil, nil, "Authorization", "Bearer kst_nope"); code != 401 {
		t.Fatalf("made-up key: %d", code)
	}
	if code := alice.do("POST", "/api/me/keys", map[string]interface{}{"name": "x", "scopes": []string{"admin"}}, nil); code != 400 {
		t.Fatalf("unknown scope: %d", code)
	}
	if code := alice.do("POST", "/api/me/keys", map[string]interface{}{"name": "x", "scopes": []string{}}, nil); code != 400 {
		t.Fatalf("no scopes: %d", code)
	}
	var withExpiry newKey
	if code := alice.do("POST", "/api/me/keys", map[string]interface{}{"name": "Month", "scopes": []string{ScopeRead}, "expiresInDays": 30}, &withExpiry); code != 201 || withExpiry.APIKey.ExpiresAt == "" {
		t.Fatalf("expiring key: %d %+v", code, withExpiry)
	}
	// dates: each one is built in the zone it is sent with, never the test process's own zone,
	// so the test holds wherever and whenever it runs (issue #170)
	checkKeyDates(t, alice)
}

// TestAPIKeysInOtherZones runs TestAPIKeys again in child processes started under zones whose
// date is ahead of UTC's from 16:00 (Taipei) and 10:00 UTC (UTC+14), to catch a date built in
// time.Local even on a UTC CI runner (issue #170). The zone is set by TZ at process start:
// changing time.Local in a running test races with the HTTP server's goroutines. The fixed-clock
// TestKeyExpiryClock covers the rule itself at any time of day.
func TestAPIKeysInOtherZones(t *testing.T) {
	if os.Getenv("KISIAUTHONG_ZONE_CHILD") != "" {
		t.Skip("already in a child process")
	}
	if testing.Short() {
		t.Skip("starts child test processes")
	}
	for _, zone := range []string{"Asia/Taipei", "Pacific/Kiritimati"} {
		t.Run(zone, func(t *testing.T) {
			cmd := exec.Command(os.Args[0], "-test.run=^TestAPIKeys$", "-test.count=1")
			cmd.Env = append(os.Environ(), "TZ="+zone, "KISIAUTHONG_ZONE_CHILD=1")
			if out, err := cmd.CombinedOutput(); err != nil {
				t.Fatalf("TestAPIKeys with TZ=%s: %v\n%s", zone, err, out)
			}
		})
	}
}

// dayIn is the date n days from today in the IANA zone tz.
func dayIn(t *testing.T, tz string, n int) string {
	t.Helper()
	loc, err := time.LoadLocation(tz)
	if err != nil {
		t.Fatal(err)
	}
	return time.Now().In(loc).AddDate(0, 0, n).Format("2006-01-02")
}

func checkKeyDates(t *testing.T, alice *client) {
	t.Helper()
	// a chosen date: the key works through the end of that day in the given zone
	day := dayIn(t, "Asia/Taipei", 10)
	var onDate newKey
	if code := alice.do("POST", "/api/me/keys", map[string]interface{}{"name": "Trip", "scopes": []string{ScopeRead}, "expiresOn": day, "tz": "Asia/Taipei"}, &onDate); code != 201 {
		t.Fatalf("key with a date: %d", code)
	}
	want, _ := endOfDay(day, "Asia/Taipei")
	if onDate.APIKey.ExpiresAt != want.UTC().Format(time.RFC3339) || !strings.HasSuffix(onDate.APIKey.ExpiresAt, "T16:00:00Z") {
		t.Fatalf("expires at %q, want the end of %s in Taipei", onDate.APIKey.ExpiresAt, day)
	}
	for _, bad := range []map[string]interface{}{
		{"expiresOn": dayIn(t, "UTC", -1), "tz": "UTC"},                 // past
		{"expiresOn": dayIn(t, "Asia/Taipei", -1), "tz": "Asia/Taipei"}, // past, in Taipei
		{"expiresOn": dayIn(t, "UTC", 11*366), "tz": "UTC"},             // too far
		{"expiresOn": "soon", "tz": "UTC"},
		{"expiresOn": day, "tz": "Mars/Base"},
	} {
		bad["name"], bad["scopes"] = "bad", []string{ScopeRead}
		if code := alice.do("POST", "/api/me/keys", bad, nil); code != 400 {
			t.Fatalf("%v: %d", bad, code)
		}
	}
}

// TestKeyExpiryClock pins the clock at 2026-12-03 07:34 in Taipei, still 2026-12-02 in UTC:
// a last day is read in the zone sent with it, and the server's own zone and the Location of
// now play no part (issue #170).
func TestKeyExpiryClock(t *testing.T) {
	now := time.Date(2026, 12, 2, 23, 34, 0, 0, time.UTC)
	cases := []struct {
		on, tz string
		days   int
		want   string // "" with ok: never expires
		ok     bool
	}{
		{"2026-12-02", "UTC", 0, "2026-12-03T00:00:00Z", true},         // today in UTC: works until midnight
		{"2026-12-01", "UTC", 0, "", false},                            // yesterday in UTC
		{"2026-12-02", "Asia/Taipei", 0, "", false},                    // yesterday in Taipei
		{"2026-12-03", "Asia/Taipei", 0, "2026-12-03T16:00:00Z", true}, // today in Taipei
		{"2026-12-02", "Pacific/Kiritimati", 0, "", false},             // yesterday at UTC+14
		{"2026-12-03", "Pacific/Kiritimati", 0, "2026-12-03T10:00:00Z", true},
		{"2026-12-01", "Etc/GMT+12", 0, "", false},                    // yesterday at UTC-12
		{"2026-12-02", "Etc/GMT+12", 0, "2026-12-03T12:00:00Z", true}, // today at UTC-12
		{"2026-12-02", "", 0, "2026-12-03T00:00:00Z", true},           // no zone: UTC
		{"2037-01-01", "UTC", 0, "", false},                           // more than 10 years
		{"2026-12-02", "Local", 0, "", false},                         // never the server's zone
		{"", "", 30, "2027-01-01T23:34:00Z", true},
		{"", "", 0, "", true},
	}
	for _, zone := range []string{"UTC", "Asia/Taipei", "Pacific/Kiritimati", "Etc/GMT+12"} {
		loc, err := time.LoadLocation(zone)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range cases {
			got, err := keyExpiry(c.on, c.tz, c.days, now.In(loc))
			if (err == nil) != c.ok || got != c.want {
				t.Errorf("now in %s, %q in %q, %d days: got %q, %v; want %q, ok %v", zone, c.on, c.tz, c.days, got, err, c.want, c.ok)
			}
		}
	}
}
