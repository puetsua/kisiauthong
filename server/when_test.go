// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 kisiauthong contributors
package main

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

// A zone is looked up once and the same Location reused (issue #197); what instant gives does not change.
func TestLoadZoneReusesLocations(t *testing.T) {
	a, err := loadZone("Asia/Taipei")
	if err != nil {
		t.Fatal(err)
	}
	b, err := loadZone("Asia/Taipei")
	if err != nil || a != b {
		t.Fatalf("second lookup: %p, %v; want the first Location %p", b, err, a)
	}
	direct, _ := time.LoadLocation("Asia/Taipei")
	when := time.Date(2026, 11, 18, 7, 30, 0, 0, time.UTC)
	if a.String() != "Asia/Taipei" || when.In(a).Format(time.RFC3339) != when.In(direct).Format(time.RFC3339) {
		t.Fatalf("cached zone %s gives %s, want %s", a, when.In(a), when.In(direct))
	}
	if _, err := loadZone("Mars/Olympus_Mons"); err == nil {
		t.Fatal("an unknown zone must fail")
	}
	zoneMu.RLock()
	_, kept := zoneCache["Mars/Olympus_Mons"]
	zoneMu.RUnlock()
	if kept {
		t.Fatal("a zone that failed to load must not be kept")
	}
	if _, err := loadZone("Mars/Olympus_Mons"); err == nil {
		t.Fatal("an unknown zone must fail every time")
	}
}

// instant gives what it gave before the cache: the same as with an uncached time.LoadLocation,
// including a wall time skipped by DST and unknown zones; normalizeWhen still refuses those.
func TestInstantUnchangedWithZoneCache(t *testing.T) {
	uncached := func(date, clock, tz string) string {
		if clock == "" || tz == "" {
			return ""
		}
		loc, err := time.LoadLocation(tz)
		if err != nil {
			return ""
		}
		at, err := time.ParseInLocation("2006-01-02 15:04", date+" "+clock, loc)
		if err != nil {
			return ""
		}
		return at.UTC().Format(time.RFC3339)
	}
	cases := []struct{ date, clock, tz string }{
		{"2026-11-19", "07:30", "Asia/Taipei"},
		{"2026-03-08", "02:30", "America/New_York"}, // skipped by DST
		{"2026-11-01", "01:30", "America/New_York"}, // happens twice
		{"2026-07-01", "12:00", "Europe/Berlin"},
		{"2026-07-01", "", "Europe/Berlin"},
		{"2026-07-01", "12:00", ""},
		{"2026-07-01", "12:00", "Not/A_Zone"},
	}
	if got := instant("2026-11-19", "07:30", "Asia/Taipei"); got != "2026-11-18T23:30:00Z" {
		t.Fatalf("instant in Taipei = %q", got)
	}
	for round := 0; round < 2; round++ { // the second round is served from the cache
		for _, c := range cases {
			if got, want := instant(c.date, c.clock, c.tz), uncached(c.date, c.clock, c.tz); got != want {
				t.Errorf("round %d: instant(%s, %s, %s) = %q, want %q", round, c.date, c.clock, c.tz, got, want)
			}
		}
	}
	for _, tz := range []string{"Not/A_Zone", "Local"} {
		date, clock, zone, at := "2026-07-01", "12:00", tz, ""
		if err := normalizeWhen(&date, &clock, &zone, &at); err == nil {
			t.Errorf("normalizeWhen accepted zone %q", tz)
		}
	}
}

// Past the limit, zones still load; they are just not kept.
func TestLoadZoneLimit(t *testing.T) {
	zoneMu.Lock()
	saved, savedMax := zoneCache, zoneCacheMax
	zoneCache, zoneCacheMax = map[string]*time.Location{}, 2
	zoneMu.Unlock()
	defer func() {
		zoneMu.Lock()
		zoneCache, zoneCacheMax = saved, savedMax
		zoneMu.Unlock()
	}()
	for _, tz := range []string{"Asia/Taipei", "Europe/Berlin", "America/New_York", "Asia/Tokyo"} {
		loc, err := loadZone(tz)
		if err != nil || loc.String() != tz {
			t.Fatalf("loadZone(%s) = %v, %v", tz, loc, err)
		}
	}
	zoneMu.RLock()
	n := len(zoneCache)
	zoneMu.RUnlock()
	if n != 2 {
		t.Fatalf("kept %d zones, want the limit 2", n)
	}
}

// Requests load zones at once (go test -race).
func TestLoadZoneConcurrent(t *testing.T) {
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			tz := []string{"Asia/Taipei", "Europe/Berlin", "America/New_York"}[i%3]
			if got := instant("2026-07-01", "12:00", tz); got == "" {
				t.Errorf("instant in %s: empty", tz)
			}
		}(i)
	}
	wg.Wait()
}

func BenchmarkInstant(b *testing.B) {
	for i := 0; i < b.N; i++ {
		instant("2026-07-01", fmt.Sprintf("%02d:00", i%24), "Asia/Taipei")
	}
}
