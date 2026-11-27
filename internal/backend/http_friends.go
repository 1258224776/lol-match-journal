package backend

import "net/http"

func (h *httpHandler) friends(w http.ResponseWriter, r *http.Request, job SyncJob) {
	var snapshot FriendSnapshot
	if !decodeHTTP(w, r, &snapshot, 2*1024*1024) {
		return
	}
	if err := validateFriendSnapshot(snapshot); err != nil {
		httpError(w, err)
		return
	}
	if snapshot.PlatformID != job.Identity.PlatformID || snapshot.OwnerPUUID != job.Identity.PUUID {
		httpFail(w, 400, "snapshot does not belong to sync identity")
		return
	}
	repo, ok := h.repo.(friendsRepository)
	if !ok {
		httpFail(w, 503, "unavailable")
		return
	}
	result, err := repo.SyncFriends(r.Context(), job.UserID, job.AccountID, job.ID, snapshot)
	httpRespond(w, result, err)
}
