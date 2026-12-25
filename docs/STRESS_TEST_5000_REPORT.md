# Combinatorial verification

The run recorded in [stress_test_5000.json](../evidence/stress_test_5000.json) used seed 42, a fresh SQLite file and the in-process FastAPI application. It completed **5,100 distinct inputs** with 750 HTTP cases, 100% of assertions passing, 37.729 seconds elapsed and a peak working set of 179.02 MiB (the committed JSON is authoritative; timing and RSS vary per run and host). This is a local offline result. No throughput or production accuracy claim follows from it.

```text
Random(42) and seeded SQL rows
   |-- engine calls --> invariants / metamorphic comparisons
   |-- TestClient --> authenticated reference and denial checks
   +-- successful case --> canonical input JSON --> SHA-256 set
                                                   |
                                cardinality, per-pillar and HTTP floors
```

The runner at `scripts/stress_test_5000.py` rejects optimized Python, duplicate digests and missing minimums. The SHA-256 set digest in the JSON lets reviewers compare input sets across runs. Opaque auth credentials, generated UUIDs and per-run times do not count toward input uniqueness. The digest identifies inputs, not the correctness of assertions. Failure raises immediately. A previous successful report must never be treated as proof of a failed run.

|Pillar|Cases|Check and boundary|Record line|
|---|---:|---|---:|
|Safety|1,200|Real basket calculations with six cities, varying diet, allergen limits, custom terms, budgets and deadlines. Separate positive synthetic cached derivation fixture checks blocking. No live inference.|113|
|Modality|400|Identical raw budget strings enter plan_turn through typed text and voice turn objects. Compare limits and filtered eligible IDs. No microphone or transcription.|128|
|Field swaps|500|Swap two actual fields, invert the permutation and reject shortened phones. Includes names in Indian scripts.|141|
|Drafts|350|Vary group size, names and address records. Check collected count, cart-side-question plan, undo and cancel.|157|
|Noise and places|400|Each noise string is paired with a spelling deletion on a locality. Check neutral planning and the phonetic candidate score. No external geocoding.|165|
|References|450|Authorized HTTP map requests with 300 owned records and 150 coordinate pairs. Check store identities, open count, labels, pin and Haversine result.|187|
|Priority and comparison|400|Permute the typed proposal, apply limits, check independent selection and compare displayed numbers with the chosen row. Separate HTTP integration test checks a complete compound turn.|212|
|Allergy lock|300|Edit owner profile in SQL. Stage removal and reject stale confirmation. Check a fresh database read.|222|
|Isolation|300|Foreign HTTP map requests for real recipient and spot IDs. Independent memory read checks isolation. Actual order denials are also checked in pillar 12.|229|
|Injection|300|Vary role, amount and dish. Check text rejection and that untrusted store descriptions cannot edit an application profile.|238|
|ETA|250|Vary deadline offset and locked cart line. Check Guardian decision, interval containment and monotone on-time probability.|249|
|Split and purchase|250|Apportion uneven totals, add real items, preview, reject an invalid challenge, place after the correct second approval, reject replay and deny another owner.|266|

### Run history

- Initial twelve-pillar run took 76.611 seconds and exited 1 on the time bound. Recipient validation rebuilt all catalogue options for every contact.
- Reading canonical schema labels and the existing city index reduced a rerun with the same inputs to 46.758 seconds. No runtime assertion was removed.
- The report above adds an unseen derivative fixture, an explicit budget check, full city ID comparisons and a typed plan plus restriction checks for comparison cases. These changes altered downstream random selections. The new digest is recorded in the JSON.

### Reproduce

Run `.\.venv\Scripts\python.exe scripts\stress_test_5000.py` in a separate process with the official ZIP present. A complete run ends with the JSON metrics and exit code zero. Runtime is sensitive to competing database and browser tests.

HTTP case counts cover the reference endpoint. The remaining checks use production Python functions and SQL in a disposable database. For separate end-to-end evidence run `tests.test_production_brain`, the SDK smoke test and the browser suite. No provider, ASR, TTS, paid model or remote service is covered by this report.
