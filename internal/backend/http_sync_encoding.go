package backend

import (
	"bytes"
	"compress/gzip"
	"errors"
	"io"
	"net/http"
	"strings"
)

const maxSyncBatchBytes = 2 * 1024 * 1024

// EncodeSyncBatch is shared by the native uploader and capacity harness. Both
// the original JSON and transmitted body remain bounded; incompressible small
// batches use the legacy identity encoding instead of growing on the wire.
func EncodeSyncBatch(plain []byte) (wire []byte, encoding string, err error) {
	if len(plain) > maxSyncBatchBytes {
		return nil, "", errors.New("同步批次过大")
	}
	var compressed bytes.Buffer
	writer, err := gzip.NewWriterLevel(&compressed, gzip.BestSpeed)
	if err != nil {
		return nil, "", err
	}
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
		return decodeHTTP(w, r, target, maxSyncBatchBytes)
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
	return decodeHTTP(w, decoded, target, maxSyncBatchBytes)
}
