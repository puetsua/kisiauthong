// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors

package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// Tag groups are removed (issue #166, ADR 0031): migration 21 drops tags.tag_group
// and every group saved with it, keeping the tags. A REST request or a merge log from
// before still works: the group it carries is ignored. MCP arguments are checked
// strictly, so create_tag rejects a group.

func TestMigrationDropsTagGroup(t *testing.T) {
	s := openTestStore(t)
	b := addTestUser(t, s, "alice", true)
	path := s.path
	nTag := len(b.data.Tags)
	if nTag == 0 {
		t.Fatal("the seeded book has no tags to carry over")
	}
	// make it a database from before migration 21, with groups saved
	for _, q := range []string{`ALTER TABLE tags ADD COLUMN tag_group TEXT NOT NULL DEFAULT ''`,
		`UPDATE tags SET tag_group='Food'`, `PRAGMA user_version = 20`} {
		if _, err := s.db.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	s.db.Close()

	s2, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.db.Close()
	var v int
	if err := s2.db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil || v != len(migrations) || v < 21 {
		t.Fatalf("user_version = %d, %v", v, err)
	}
	if has, err := hasColumnDB(s2.db, "tags", "tag_group"); err != nil || has {
		t.Fatalf("tag_group still there: %v %v", has, err)
	}
	b2, err := s2.book("usr-alice")
	if err != nil {
		t.Fatal(err)
	}
	if len(b2.data.Tags) != nTag {
		t.Fatalf("tags lost: %d/%d", len(b2.data.Tags), nTag)
	}
	tg := b2.data.Tags[0]
	tg.Memo = "after the upgrade"
	if err := b2.updateTag(tg); err != nil || b2.data.tagByID(tg.ID).Memo != "after the upgrade" {
		t.Fatalf("tag edit on an upgraded database: %v", err)
	}
}

func TestTagGroupIgnored(t *testing.T) {
	srv, s := testServer(t)
	addTestUser(t, s, "alice", false)
	alice := newClient(t, srv)
	signedIn(t, alice, "alice")

	// a request from an older page still sends a group: accepted, not kept
	var lunch, dinner Tag
	if code := alice.do("POST", "/api/tags", map[string]interface{}{"name": "Lunch", "group": "Food"}, &lunch); code != 201 {
		t.Fatalf("create with a group: %d", code)
	}
	if code := alice.do("POST", "/api/tags", map[string]interface{}{"name": "Dinner"}, &dinner); code != 201 {
		t.Fatalf("create: %d", code)
	}
	if code := alice.do("PUT", "/api/tags/"+lunch.ID, map[string]interface{}{"name": "Lunch", "group": "Food"}, nil); code != 200 {
		t.Fatalf("edit with a group: %d", code)
	}
	var st struct {
		Tags []map[string]interface{} `json:"tags"`
	}
	alice.do("GET", "/api/state", nil, &st)
	for _, x := range st.Tags {
		if _, has := x["group"]; has {
			t.Fatalf("a group is sent: %v", x)
		}
	}

	// a merge logged before the upgrade, its tags with a group, still undoes
	var p MergePreview
	if code := alice.do("POST", "/api/tags/"+lunch.ID+"/merge", map[string]interface{}{"sourceIds": []string{dinner.ID}}, &p); code != 200 || p.MergeID == "" {
		t.Fatalf("merge: %d %+v", code, p)
	}
	res, err := s.db.Exec(`UPDATE tag_merges SET log_json=replace(log_json, '"name":"Dinner"', '"name":"Dinner","group":"Food"') WHERE id=?`, p.MergeID)
	if n, _ := res.RowsAffected(); err != nil || n != 1 {
		t.Fatalf("old log: %v", err)
	}
	if code := alice.do("POST", "/api/tag-merges/"+p.MergeID+"/undo", nil, nil); code != 200 {
		t.Fatalf("undo of an old log: %d", code)
	}
}

func TestMCPTagGroupGone(t *testing.T) {
	s := openTestStore(t)
	b := addTestUser(t, s, "alice", false)
	if _, err := toolCreateTag(b, json.RawMessage(`{"name":"Coffee"}`)); err != nil {
		t.Fatal(err)
	}
	if _, err := toolCreateTag(b, json.RawMessage(`{"name":"Tea","group":"Food"}`)); err == nil {
		t.Fatal("create_tag accepted a group")
	}
	out, err := toolListTags(b, nil)
	if err != nil {
		t.Fatal(err)
	}
	if js, _ := json.Marshal(out); strings.Contains(string(js), `"group"`) {
		t.Fatalf("list_tags: %s", js)
	}
}
