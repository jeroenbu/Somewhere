# Settings and personal backups

Use the header for language and theme. The monitor follows the system, the sun selects light mode and the moon selects dark mode. Open **Instellingen** from the menu for game preferences and backups. Preferences apply immediately and are local
to this browser and origin. The system theme follows changes to the operating
system. Round count and movement initialise the solo setup controls; each game
can override them. The larger map can still be collapsed during play. Language
uses the existing header picker and its URL fallback.

## Transfer

Download a backup, keep the JSON private, then select it under settings in the
destination browser. The file includes notes and approximate locations in plain text. Rounds from
older versions also contain exact start coordinates.
No file contents are sent to a server. The preview compares local and incoming
counts and preferences. Check the replacement consent box and confirm to apply.
Cancelling or selecting another file discards the preview and consent. A changed
local snapshot requires a new preview.

A full import **replaces** the supported records, including removing records
absent from the backup. An original atlas-only JSON array is migrated to fresh
round IDs and replaces just the atlas. Identical visits remain distinct.
A backup is the way to undo a completed import. Save one before replacing data.

## Format and recovery

Version 1 has three fields: `format` ("somewhere"), `version` (1) and `data`
(an object indexed by the recognised local storage keys). Values are decoded
JSON, except the language which is already plain text. The allowlist in
[src/settings/storage.ts](../src/settings/storage.ts) covers settings, language,
atlas visits, place notes, quiz results, area lists, favourite maps, best streak, panorama
starts and current catalogue selection history. Other origin data and the
temporary recovery record are excluded. Unknown versions, keys and malformed
records are rejected before writes. A version from before favourite maps therefore
refuses a backup that contains them. The same applies to atlas visits with scoreboard details. When damaged entries exist, you can explicitly opt into a partial download of readable entries. A partial backup still replaces all managed data on import. An import can
still replace damaged records; the preview counts unreadable entries separately.

Immediately before replacement, the browser saves and reads back a recovery
journal containing the exact previous strings for changed keys and null for
new keys. Insufficient space for that copy cancels the import. Removing the
journal commits the replacement. On write failure or the next startup after
interruption, recovery validates the entire list of unique managed keys and
string/null values, releases space, restores the old bytes and removes the
journal last. Earlier values can themselves be malformed. Startup refreshes language and in-memory history after recovery without reloading the page. If recovery is blocked,
the journal remains for another attempt and further transfers are blocked.
Restore browser storage access and reopen the game to retry. Older versioned history keys are recognised during recovery. If a broken recovery record cannot be restored, Settings offers a last-resort option to discard it after confirmation. This leaves the current, potentially incomplete data in place.

Import files are limited to 16 MiB before parsing. Browsers with Web Locks
serialise exports, previews, confirmed replacements, recovery and journal discard across
tabs on the same origin. The lock is released while you review a preview.
Confirmation checks the snapshot again under the lock, so a second tab must
preview again if the first import changed its data.

Chromium can hand over the lock before another tab's `localStorage` writes
arrive. A lock holder that may change storage therefore raises a counter in the
IndexedDB database `somewhere-backup` before its first write, and copies it into
`localStorage` after its last write ([handover.ts](../src/settings/handover.ts)).
Raising is atomic, so the counter never decreases and two writers never share a
value. The next holder waits until its own `localStorage` shows the counter, so
it sees all writes of the previous holder. The counter holds no personal data
and is not part of a backup.

If the counter does not arrive within three seconds, the previous holder has
gone, for example because its tab closed mid-import. Export, preview and import
then stop and ask you to try again; a second attempt works. A tab that starts
during such a transfer instead waits three more seconds for the journal
removal, then rolls back the interrupted import from its journal. A finished
import whose writes take longer than those six seconds to reach the new tab
would also be rolled back; the previous behaviour, keeping the journal until a
later launch, could block recovery for good when storage was full. The waiting
tab aligns its counter, so clearing only `localStorage` cannot block later
transfers. Without a usable counter (IndexedDB unavailable, not answering
within a second, or a tab still running an older version) and in browsers
without Web Locks, startup recovery first gives the journal removal three
seconds to arrive, and other transfers proceed without waiting.

Close other game tabs for a transfer. Ordinary gameplay writes and clearing
browser storage do not use the backup lock. Browsers without Web Locks retain
the snapshot and recovery checks but cannot serialise competing imports.

Run `node --test tests/unit/settings.test.mjs tests/unit/handover.test.mjs` and
`node tests/browser/settings.smoke.mjs` for focused checks.
