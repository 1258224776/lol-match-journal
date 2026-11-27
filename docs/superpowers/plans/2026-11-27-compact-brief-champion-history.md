# Compact briefs and champion history

Use the approved 2XKO palette, clipped headings and restrained hard shadows.

1. Reduce the inline ten-player brief to portraits, KDA, equipment and augments. Keep team grouping, identity-scoped fetching, keyboard access and retry behavior.
2. Widen history with a separate 260px champion ranking sidebar. Aggregate every stored match in the selected account/mode/patch scope, not just loaded history.
3. Open champion history in the same browser window at `#/champions/<id>`. Query all pages by champion on the server. Keep the dashboard's filters, loaded rows, expanded briefs and scroll position on return.
4. Add validated champion filtering and scope-bound cursors in the Go backend. Preserve favorite champion compatibility while returning the complete sorted champion count list in profile.
5. Verify HTTP validation, database pagination/ownership/version boundaries, desktop/mobile navigation and compact briefs. Deploy backend and frontend together to the existing private test environment, then push the private repository.

Files: backend contracts/http_sync/store_queries and focused tests; web app/index; match-brief JS/CSS; new champion-history JS/CSS; browser regression scripts.
