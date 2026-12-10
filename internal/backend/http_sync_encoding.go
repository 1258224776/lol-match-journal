package backend

import (
	"bytes"
	"compress/gzip"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
)

type syncBatchRequest struct {
	Matches []MatchUpload `json:"matches"`
}

const maxSyncBatchBytes = 2 * 1024 * 1024
const maxSyncBatchBytesV2 = 4 * 1024 * 1024

// EncodeSyncBatch is shared by the native uploader and capacity harness. Both
// the original JSON and transmitted body remain bounded; incompressible small
// batches use the legacy identity encoding instead of growing on the wire.
func EncodeSyncBatch(plain []byte) (wire []byte, encoding string, err error) {
	if len(plain) > maxSyncBatchBytes {
		return nil, "", errors.New("同步批次过大")
	}
	var compressed bytes.Buffer
	writer := gzip.NewWriter(&compressed)
	if _, err := writer.Write(plain); err != nil {
		return nil, "", err
	}
	if err := writer.Close(); err != nil {
		return nil, "", err
	}
	if compressed.Len() >= len(plain) {
		return plain, "", nil
	}
	return compressed.Bytes(), "gzip", nil
}

// decodeSyncBatch runs only after upload admission. Wire bytes are capped
// before gzip parses its header; decodeHTTP separately bounds expanded JSON.
// Streaming decompression never allocates an unbounded expanded buffer.
func decodeSyncBatch(w http.ResponseWriter, r *http.Request, target any) bool {
	format := strings.TrimSpace(strings.Join(r.Header.Values("X-Haidou-Batch-Format"), ","))
	if format != "" && format != CompactSyncBatchFormat && format != CompactSyncBatchFormatV2 {
		httpFail(w, http.StatusUnsupportedMediaType, "unsupported batch format")
		return false
	}
	encoding := strings.ToLower(strings.TrimSpace(strings.Join(r.Header.Values("Content-Encoding"), ",")))
	if encoding != "" && encoding != "identity" && encoding != "gzip" {
		httpFail(w, http.StatusUnsupportedMediaType, "unsupported content encoding")
		return false
	}
	if r.ContentLength > maxSyncBatchBytes {
		httpFail(w, http.StatusRequestEntityTooLarge, "request too large")
		return false
	}
	if encoding != "gzip" {
		return decodeSyncBatchJSON(w, r, target, format)
	}
	compressed := http.MaxBytesReader(w, r.Body, maxSyncBatchBytes)
	reader, err := gzip.NewReader(compressed)
	if err != nil {
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			httpFail(w, http.StatusRequestEntityTooLarge, "request too large")
		} else {
			httpFail(w, http.StatusBadRequest, "invalid gzip request")
		}
		return false
	}
	defer reader.Close()
	decoded := r.Clone(r.Context())
	decoded.Body = io.NopCloser(reader)
	return decodeSyncBatchJSON(w, decoded, target, format)
}

func decodeSyncBatchJSON(w http.ResponseWriter, r *http.Request, target any, format string) bool {
	if format == "" {
		return decodeHTTP(w, r, target, maxSyncBatchBytes)
	}
	media, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || media != "application/json" {
		httpFail(w, 415, "Content-Type must be application/json")
		return false
	}
	body, e := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSyncBatchBytes))
	if e != nil {
		var big *http.MaxBytesError
		if errors.As(e, &big) {
			httpFail(w, 413, "request too large")
		} else {
			httpFail(w, 400, "cannot read request")
		}
		return false
	}
	maxMatches := 10
	if format == CompactSyncBatchFormatV2 {
		maxMatches = 25
	}
	if matchesTarget, ok := target.(*syncBatchRequest); ok {
		if err := DecodeCompactSyncBatchInto(body, maxMatches, &matchesTarget.Matches); err != nil {
			status := http.StatusBadRequest
			if errors.Is(err, errCompactTooLarge) {
				status = http.StatusRequestEntityTooLarge
			}
			httpFail(w, status, "invalid compact sync batch")
			return false
		}
		return true
	}
	var plain []byte
	var err error
	if format == CompactSyncBatchFormatV2 {
		plain, err = DecodeCompactSyncBatchV2(body)
	} else {
		plain, err = DecodeCompactSyncBatch(body)
	}
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, errCompactTooLarge) {
			status = http.StatusRequestEntityTooLarge
		}
		httpFail(w, status, "invalid compact sync batch")
		return false
	}
	decoded := r.Clone(r.Context())
	decoded.Body = io.NopCloser(bytes.NewReader(plain))
	return decodeHTTP(w, decoded, target, maxSyncBatchBytes)
}
