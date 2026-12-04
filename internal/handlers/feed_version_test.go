package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestBumpFeedOnWrite(t *testing.T) {
	status := http.StatusOK
	h := BumpFeedOnWrite(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(status) }))
	call := func(method, path string) int64 {
		before := feedVersion.Load()
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(method, path, nil))
		return feedVersion.Load() - before
	}
	if call("POST", "/api/notices") != 1 || call("DELETE", "/api/jobs/3") != 1 || call("PUT", "/api/admin/events/2") != 1 {
		t.Fatal("successful notice/job/event writes must bump the version")
	}
	if call("GET", "/api/notices") != 0 || call("POST", "/api/posts") != 0 {
		t.Fatal("reads and unrelated writes must not bump")
	}
	status = http.StatusForbidden
	if call("POST", "/api/notices") != 0 {
		t.Fatal("failed writes must not bump")
	}
}
