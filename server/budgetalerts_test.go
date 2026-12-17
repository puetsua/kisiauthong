// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"testing"
)

// Budget alert thresholds (issue #215, ADR 0033): per-user Settings switch (off by default)
// and per-spending-budget percentage stages (fallback [80, 100] when unset).

func TestEffectiveAlertThresholds(t *testing.T) {
	if got := effectiveAlertThresholds(nil); !slices.Equal(got, []int{80, 100}) {
		t.Fatalf("nil: %v", got)
	}
	if got := effectiveAlertThresholds([]int{}); !slices.Equal(got, []int{80, 100}) {
		t.Fatalf("empty: %v", got)
	}
	got := effectiveAlertThresholds(nil)
	got[0] = 1
	if !slices.Equal(defaultAlertThresholds, []int{80, 100}) {
		t.Fatal("effectiveAlertThresholds mutated the default")
	}
	custom := []int{90, 110}
	if got := effectiveAlertThresholds(custom); !slices.Equal(got, custom) {
		t.Fatalf("custom: %v", got)
	}
}

func TestBudgetAlertThresholdSetting(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	addTestUser(t, s, "bob", false)
	alice, bob := newClient(t, srv), newClient(t, srv)
	signedIn(t, alice, "alice")
	signedIn(t, bob, "bob")

	var got Settings
	if code := alice.do("GET", "/api/settings", nil, &got); code != 200 || got.General.BudgetAlertThresholds {
		t.Fatalf("default setting: %d %+v", code, got.General)
	}
	if code := alice.do("PUT", "/api/settings", map[string]interface{}{"general": map[string]interface{}{"budgetAlertThresholds": true}}, &got); code != 200 || !got.General.BudgetAlertThresholds {
		t.Fatalf("turn on: %d %+v", code, got.General)
	}
	// partial general PUT keeps the switch on
	if code := alice.do("PUT", "/api/settings", map[string]interface{}{"general": map[string]interface{}{"pageWidth": "wide"}}, &got); code != 200 || !got.General.BudgetAlertThresholds || got.General.PageWidth != "wide" {
		t.Fatalf("partial PUT lost switch: %d %+v", code, got.General)
	}
	// another user is unaffected
	var bobSet Settings
	if code := bob.do("GET", "/api/settings", nil, &bobSet); code != 200 || bobSet.General.BudgetAlertThresholds {
		t.Fatalf("bob should stay off: %d %+v", code, bobSet.General)
	}
	// turn back off
	if code := alice.do("PUT", "/api/settings", map[string]interface{}{"general": map[string]interface{}{"budgetAlertThresholds": false}}, &got); code != 200 || got.General.BudgetAlertThresholds {
		t.Fatalf("turn off: %d %+v", code, got.General)
	}
}

func TestBudgetAlertThresholdsValidation(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", true)
	c := newClient(t, srv)
	signedIn(t, c, "alice")

	// valid unsorted list is sorted ascending and stored
	var tag Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Dining", "currency": "TWD", "limitMinor": 500000,
		"alertThresholds": []int{110, 80, 100},
	}, &tag); code != 201 || !slices.Equal(tag.AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("create sorted: %d %+v", code, tag)
	}

	// omitted on PUT keeps stored thresholds (e.g. when setting is OFF or old client)
	var updated Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, map[string]interface{}{
		"name": "[TEST] Dining", "currency": "TWD", "limitMinor": 600000,
	}, &updated); code != 200 || !slices.Equal(updated.AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("PUT without alertThresholds lost them: %d %+v", code, updated)
	}

	// explicit empty list clears stored thresholds back to unset
	var cleared Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, map[string]interface{}{
		"name": "[TEST] Dining", "currency": "TWD", "limitMinor": 600000,
		"alertThresholds": []int{},
	}, &cleared); code != 200 || len(cleared.AlertThresholds) != 0 {
		t.Fatalf("PUT empty array should clear: %d %+v", code, cleared)
	}

	// boundary values: 1 and 1000, up to 10 entries
	ten := []int{1, 20, 40, 60, 80, 90, 100, 110, 150, 1000}
	var bounded Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, map[string]interface{}{
		"name": "[TEST] Dining", "currency": "TWD", "limitMinor": 600000,
		"alertThresholds": ten,
	}, &bounded); code != 200 || !slices.Equal(bounded.AlertThresholds, ten) {
		t.Fatalf("10 entries at bounds: %d %+v", code, bounded)
	}

	// invalid lists are rejected with 400
	bad := [][]int{
		{0},
		{-10},
		{1001},
		{80, 80},
		{10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110}, // 11 entries (> max 10)
	}
	for _, list := range bad {
		if code := c.do("POST", "/api/tags", map[string]interface{}{
			"name": "[TEST] Bad", "currency": "TWD", "limitMinor": 10000, "alertThresholds": list,
		}, nil); code != 400 {
			t.Errorf("expected 400 for %v, got %d", list, code)
		}
	}

	// fractional number rejected as invalid JSON
	req, _ := http.NewRequest("POST", srv.URL+"/api/tags", bytes.NewBufferString(`{"name":"[TEST] Frac","currency":"TWD","limitMinor":10000,"alertThresholds":[80.5]}`))
	req.Header.Set("Content-Type", "application/json")
	res, err := c.c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 400 {
		t.Errorf("fractional threshold: got %d, want 400", res.StatusCode)
	}

	// dropped on plain category and income target
	var plain, inc Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Plain", "alertThresholds": []int{80, 100},
	}, &plain); code != 201 || len(plain.AlertThresholds) != 0 {
		t.Errorf("plain category kept thresholds: %d %+v", code, plain)
	}
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Salary", "currency": "TWD", "limitMinor": 500000, "budgetKind": "income",
		"alertThresholds": []int{80, 100},
	}, &inc); code != 201 || len(inc.AlertThresholds) != 0 {
		t.Errorf("income target kept thresholds: %d %+v", code, inc)
	}

	// switching spending budget -> income target drops thresholds
	var switched Tag
	if code := c.do("PUT", "/api/tags/"+tag.ID, map[string]interface{}{
		"name": "[TEST] Dining", "currency": "TWD", "limitMinor": 600000, "budgetKind": "income",
	}, &switched); code != 200 || len(switched.AlertThresholds) != 0 {
		t.Errorf("switched to income kept thresholds: %d %+v", code, switched)
	}
}

func TestBudgetAlertThresholdsStateExportImportAndMCP(t *testing.T) {
	srv, s := testServer(t)
	alice := addTestUser(t, s, "alice", true)
	c := newClient(t, srv)
	signedIn(t, c, "alice")

	var tag Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Groceries", "currency": "TWD", "limitMinor": 1000000,
		"alertThresholds": []int{80, 100, 110},
	}, &tag); code != 201 {
		t.Fatalf("create: %d", code)
	}

	// /api/state exposes alertThresholds
	var st struct {
		Tags []map[string]interface{} `json:"tags"`
	}
	if code := c.do("GET", "/api/state", nil, &st); code != 200 {
		t.Fatalf("state: %d", code)
	}
	found := false
	for _, x := range st.Tags {
		if x["id"] == tag.ID {
			found = true
			raw, _ := json.Marshal(x["alertThresholds"])
			if string(raw) != "[80,100,110]" {
				t.Errorf("state alertThresholds: %s", raw)
			}
		}
	}
	if !found {
		t.Fatal("tag missing from /api/state")
	}

	// /api/tags/{id}/budget exposes alertThresholds
	var bud map[string]interface{}
	if code := c.do("GET", "/api/tags/"+tag.ID+"/budget", nil, &bud); code != 200 {
		t.Fatalf("budget endpoint: %d", code)
	}
	if raw, _ := json.Marshal(bud["alertThresholds"]); string(raw) != "[80,100,110]" {
		t.Errorf("budget endpoint alertThresholds: %s", raw)
	}

	// an unset spending budget stays empty in storage and falls back to [80, 100] on read
	var bare Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Bare", "currency": "TWD", "limitMinor": 100000,
	}, &bare); code != 201 || len(bare.AlertThresholds) != 0 {
		t.Fatalf("unset stays empty on write: %d %+v", code, bare)
	}
	var bareView map[string]interface{}
	if code := c.do("GET", "/api/tags/"+bare.ID+"/budget", nil, &bareView); code != 200 {
		t.Fatalf("bare budget: %d", code)
	}
	if raw, _ := json.Marshal(bareView["alertThresholds"]); string(raw) != "[80,100]" {
		t.Errorf("unset spending budget fallback: %s", raw)
	}
	var inc Tag
	if code := c.do("POST", "/api/tags", map[string]interface{}{
		"name": "[TEST] Target", "currency": "TWD", "limitMinor": 100000, "budgetKind": "income",
	}, &inc); code != 201 {
		t.Fatalf("income: %d", code)
	}
	var incView map[string]interface{}
	if code := c.do("GET", "/api/tags/"+inc.ID+"/budget", nil, &incView); code != 200 {
		t.Fatalf("income budget: %d", code)
	}
	if _, ok := incView["alertThresholds"]; ok {
		t.Errorf("income budget should not carry alert thresholds: %v", incView["alertThresholds"])
	}
	if code := c.do("GET", "/api/state", nil, &st); code != 200 {
		t.Fatalf("state after bare: %d", code)
	}
	for _, x := range st.Tags {
		if x["id"] == bare.ID {
			if raw, _ := json.Marshal(x["alertThresholds"]); string(raw) != "[80,100]" {
				t.Errorf("state unset fallback: %s", raw)
			}
		}
	}

	// /api/export carries alertThresholds, and importing back into a fresh book preserves them
	var exported Data
	if code := c.do("GET", "/api/export", nil, &exported); code != 200 {
		t.Fatalf("export: %d", code)
	}
	var expTag, expBare *Tag
	for i := range exported.Tags {
		switch exported.Tags[i].ID {
		case tag.ID:
			expTag = &exported.Tags[i]
		case bare.ID:
			expBare = &exported.Tags[i]
		}
	}
	if expBare == nil || len(expBare.AlertThresholds) != 0 {
		t.Fatalf("export keeps an unset list empty: %+v", expBare)
	}
	if expTag == nil || !slices.Equal(expTag.AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("export tag: %+v", expTag)
	}
	// simulate JSON import/restore into a second user's book
	rawExp, err := json.Marshal(exported)
	if err != nil {
		t.Fatal(err)
	}
	var imported Data
	if err := json.Unmarshal(rawExp, &imported); err != nil {
		t.Fatal(err)
	}
	restored := addTestUser(t, s, "restore", false)
	for _, tg := range imported.Tags {
		if err := restored.insertTag(tg); err != nil {
			t.Fatalf("import insertTag %s: %v", tg.ID, err)
		}
	}
	if err := restored.reload(); err != nil {
		t.Fatal(err)
	}
	if got := restored.data.tagByID(tag.ID); got == nil || !slices.Equal(got.AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("restored tag: %+v", got)
	}

	// MCP list_categories and create_tag
	if _, err := toolCreateTag(alice, json.RawMessage(`{"name":"[TEST] MCP","currency":"TWD","budget":"5000","alertThresholds":[120,75]}`)); err != nil {
		t.Fatalf("mcp create_tag: %v", err)
	}
	out, err := toolListTags(alice, json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("mcp list_categories: %v", err)
	}
	js, _ := json.Marshal(out)
	var v struct {
		Categories []struct {
			Name   string                 `json:"name"`
			Budget map[string]interface{} `json:"budget"`
		}
	}
	_ = json.Unmarshal(js, &v)
	sawGroc, sawMCP, sawBare := false, false, false
	for _, cat := range v.Categories {
		switch cat.Name {
		case "[TEST] Groceries":
			sawGroc = true
			if b, _ := json.Marshal(cat.Budget["alertThresholds"]); string(b) != "[80,100,110]" {
				t.Errorf("mcp Groceries alertThresholds: %s", b)
			}
		case "[TEST] MCP":
			sawMCP = true
			if b, _ := json.Marshal(cat.Budget["alertThresholds"]); string(b) != "[75,120]" {
				t.Errorf("mcp MCP alertThresholds: %s", b)
			}
		case "[TEST] Bare":
			sawBare = true
			if b, _ := json.Marshal(cat.Budget["alertThresholds"]); string(b) != "[80,100]" {
				t.Errorf("mcp unset fallback: %s", b)
			}
		case "[TEST] Target":
			if _, ok := cat.Budget["alertThresholds"]; ok {
				t.Errorf("mcp income should not carry alert thresholds")
			}
		}
	}
	if !sawGroc || !sawMCP || !sawBare {
		t.Errorf("mcp categories missing: groc=%v mcp=%v bare=%v", sawGroc, sawMCP, sawBare)
	}
}

func TestMergeKeepsAlertThresholdsAndStageDismissals(t *testing.T) {
	b := sampleBook(t)
	src := Tag{ID: "tag-test-src", Name: "[TEST] Coffee", Currency: "TWD", Cycle: "monthly", LimitMinor: i64(200000), AlertThresholds: []int{80, 100, 110}}
	dst := Tag{ID: "tag-test-dst", Name: "[TEST] Drinks"}
	for _, x := range []*Tag{&src, &dst} {
		if err := b.prepareTag(x, nil); err != nil {
			t.Fatal(err)
		}
		if err := b.insertTag(*x); err != nil {
			t.Fatal(err)
		}
	}
	if err := b.reload(); err != nil {
		t.Fatal(err)
	}
	stageKey := "budget-stage:tag-test-src:2026-12-01:80"
	keepKey := "budget-stage:tag-food:2026-12-01:100"
	if err := b.saveJSONSetting("notifications", NotificationSettings{Dismissed: []string{stageKey, keepKey}}); err != nil {
		t.Fatal(err)
	}

	p, err := b.mergeTags(dst.ID, MergeRequest{SourceIDs: []string{src.ID}})
	if err != nil {
		t.Fatal(err)
	}
	if got := b.data.tagByID(dst.ID); got == nil || !slices.Equal(got.AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("merged tag thresholds: %+v", got)
	}
	if p.DroppedKeys != 1 {
		t.Fatalf("expected 1 dropped notification key, got %d", p.DroppedKeys)
	}
	set, err := b.loadSettings()
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(set.Notifications.Dismissed, []string{keepKey}) {
		t.Fatalf("dismissed after merge: %v", set.Notifications.Dismissed)
	}

	// editing thresholds after merge makes undo refuse
	edited := *b.data.tagByID(dst.ID)
	edited.AlertThresholds = []int{90, 100}
	if err := b.updateTag(edited); err != nil {
		t.Fatal(err)
	}
	if _, err := b.undoMerge(p.MergeID); err == nil {
		t.Fatal("expected undo to refuse after thresholds were edited")
	}
	// put thresholds back so undo succeeds
	edited.AlertThresholds = []int{80, 100, 110}
	if err := b.updateTag(edited); err != nil {
		t.Fatal(err)
	}
	if _, err := b.undoMerge(p.MergeID); err != nil {
		t.Fatalf("undo: %v", err)
	}
	if got := b.data.tagByID(src.ID); got == nil || !slices.Equal(got.AlertThresholds, []int{80, 100, 110}) {
		t.Errorf("undo source thresholds: %+v", got)
	}
	if got := b.data.tagByID(dst.ID); got == nil || len(got.AlertThresholds) != 0 || got.LimitMinor != nil {
		t.Errorf("undo target: %+v", got)
	}
	set, err = b.loadSettings()
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(set.Notifications.Dismissed, stageKey) {
		t.Errorf("undo should restore dropped stage key: %v", set.Notifications.Dismissed)
	}
}

func TestMigration24BudgetAlertThresholds(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v23.db")
	s, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	addTestUser(t, s, "alice", false)
	for _, q := range []string{
		`ALTER TABLE tags DROP COLUMN alert_thresholds`,
		`PRAGMA user_version = 23`,
		`INSERT INTO tags(user_id,id,name,limit_minor,cycle,currency,budget_kind) VALUES('usr-alice','b-spend','Food',600000,'monthly','TWD','spending')`,
	} {
		if _, err := s.db.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	s.db.Close()

	s2, err := openStore(path) // runs migration 24
	if err != nil {
		t.Fatal(err)
	}
	defer s2.db.Close()
	b2, err := s2.book("usr-alice")
	if err != nil {
		t.Fatal(err)
	}
	tg := b2.data.tagByID("b-spend")
	if tg == nil || len(tg.AlertThresholds) != 0 {
		t.Fatalf("migrated tag: %+v", tg)
	}
	// can save and reload thresholds after migration
	tg.AlertThresholds = []int{80, 100, 110}
	if err := b2.updateTag(*tg); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	handleExport(rec, httptest.NewRequest(http.MethodGet, "/api/export", nil), b2)
	var d Data
	if err := json.Unmarshal(rec.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	if len(d.Tags) != 1 || !slices.Equal(d.Tags[0].AlertThresholds, []int{80, 100, 110}) {
		t.Fatalf("export after migration write: %+v", d.Tags)
	}
}
