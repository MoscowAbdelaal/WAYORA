# ITN-12 testing report

Date: 2026-11-14. Branch: feature/ITN-12-activity-image-management. No staging, commit or push performed.

Standalone results: **26 image/shared-media tests + 37 activity CRUD tests + 15 grouping tests + 26 reorder tests = 104 passed, 0 failed**. Build passed. Lint passed with five existing duplicate-key warnings in unrelated flight tests. Existing Jest media suite failed at TypeScript parsing before executing tests (0 tests run). No dependency or Jest configuration changes. [Reproduction and boundaries](../architecture/itinerary-activity-images-integration.md).

| Acceptance criterion / case | Expected | Actual automated result | Status |
| --- | --- | --- | --- |
| Owner attaches valid images | 201, stored bytes and activity-linked URLs | PNG/JPG accepted; ready media metadata and exact PNG bytes persisted | PASS |
| Owner removes an existing image | 200, selected association/unused bytes removed | Metadata absent, bytes absent, old URL 404 and list empty | PASS |
| Invalid formats/oversized files rejected | 400 invalid signature/MIME; 413 oversized multipart | GIF/text/spoofed MIME rejected; >5 MiB rejected; exactly 5 MiB accepted | PASS |
| Maximum five images | Sixth rejected across repeated/batch/concurrent uploads | 400 at capacity; six concurrent mixed-route requests yield five successes; ID casing does not bypass cap | PASS |
| Persistence | Re-list/recreate service sees same records; deletion durable | Owner GET and a new service instance return persisted metadata; removed records/files absent | PASS |
| Unauthorized modification denied | Distinct user cannot upload/remove | All four roles denied on feature/generic routes for Private and Public itineraries; data/files unchanged | PASS |
| Appropriate invalid-request errors | Missing/wrong file field/count, bad IDs and wrong activity denied | 400/404 as documented; missing/invalid cookies 401; forced-password sessions 403 | PASS |
| Shared file retention | Do not delete bytes referenced by other media metadata | Legacy shared metadata simulation retains bytes until final reference removed | PASS |
| Atomic count/rollback behavior | Failed batch preserves existing images and removes its own artifacts | Capacity/finalization/storage failure checks pass; removed activity detected after upload causes cleanup | PASS |
| Other shared consumers | Hotel ownership and airline logo replacement behavior preserved | Hotel uploader removal restriction and logo limit/invalid replacement/cleanup regression tests pass | PASS |
| OpenAPI | Multipart feature routes, five-file limit, list/remove documented | Generated OpenAPI assertions pass | PASS |

The new suite includes one fail-closed ownership unit case and 25 HTTP/service/filesystem/OpenAPI cases. Real compiled production code, local MongoDB indexes and temporary storage are exercised. Only session identity is stubbed, so login issuance is not claimed tested. The existing media Jest fixture remains present but its runner could not execute it; native shared-consumer regressions provide the executed evidence.

No manual Swagger results are claimed. Follow [manual scenarios](itn12-swagger.md) before authorizing a commit. Shared image byte URLs remain publicly retrievable by URL under GEN-08. General orphan cleanup after later activity/day/itinerary deletion is outside this change; see the integration boundaries. Budget and image attachment remain separate concerns; this task does not complete ITN-14/ITN-18.
