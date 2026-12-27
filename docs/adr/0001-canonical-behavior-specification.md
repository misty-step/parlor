# ADR 0001 · One behavior contract

## Current decision · 2026-12-25

[Intent](../../intent/) is the only acceptance catalog. The studio's December 25
decision replaces the October file format. Keep permanent US IDs and criterion
numbers. The earlier “live” designation on US-001 through US-015 meant implemented
at the time. US-020 had no designation. Neither establishes current proof.

Use one plain Markdown list per area. Each top-level number is stable within its
file. Bold the human outcome and indent the actor, conditions and numbered
acceptance criteria beneath it. For example, `rooms/6` names US-006 and US-006.1
names its first criterion. Keep gaps and never reuse an ID. A new heading or
unindented list can change what Overmind reads. Keep indexes outside this folder.

- [Room](../../intent/rooms.md), [play](../../intent/play.md) and [site](../../intent/site.md) promises own stories and hard limits together. State what must hold even on failure, who can act and which side of a boundary counts.
- [Product](../../intent/product.md) owns business boundaries, preferences, exclusions, visual anchors and release conditions. Link to the actual tokens and catalog. Keep design choices distinct from safety limits.
- [Visitor walks](../../automations/simulacra/) pair situations with promises. [Local orders](../../automations/) check outcomes nobody sees. The [design contract](../../intent/design/contract.md) can change without renumbering promises. The [verification guide](../verification.md) maps checks and gaps. Change intent and affected checks together. Keep run receipts with the run.

The [story pointer](../../USER_STORIES.md) and [owner skill](../../skills/parlor/SKILL.md) lead here. Tutorials and API references explain usage. Technical choices stay in decision records.

## October 2026 decision history

The foundations audit t_1133c3dc found four accurate but incomplete stories in
USER_STORIES.md and an obsolete proposed status/evidence reference for the shipped
website. Powder item `parlor-foundations-spec-20261014`, commissioned by Kaylee,
authorizes consolidation and verification, not behavior changes.

### Review

The implementing engineer in t_a1c6aa6d classifies US-004 as live based on the
shipped website and executable browser checks, with independent designer
concurrence in PR16. This resolves the old “pending operator review” label;
MIS-167 is historical context, not acceptance evidence. “Live” means implemented,
not universal device or deployment certification. A failing criterion remains a
defect, not a reason to weaken the contract; the gallery-link defect is owned by
sibling t_4c69e952.
