# Playing together

Everyone runs the same version of Somewhere on their own computer. For Street View, run `npm run dev` with a key on each computer. For practice only, run `npm run demo`, open the address shown next to **Local** in the terminal and select **Play together**. Players can use different port numbers. Each player’s game server stays local.

## Connecting

The invitation and answer both identify the game protocol (currently version 4) and the World catalogue. If either version differs, update both computers and exchange new codes. This also applies to short codes.

Choose a screen name if you like. Select **Watch only** to join as a spectator. By default, you exchange two codes. With a [self-hosted pairing service](./koppelen.md), you share just six characters and the browser sends the answer automatically.

1. Choose a host. Open **Play together** on each computer. The default settings are intended for playing over the internet.
2. The host selects **Host a game** and privately shares the full invitation code with one guest.
3. The guest selects **Join a game**, pastes the code and selects **Connect**. The guest then sends the answer code back to the host privately.
4. The host pastes the answer into the open field and selects **Connect**. Wait for confirmation and repeat with a fresh invitation for each additional guest.
5. Choose **Explore together**, **Bullseye**, **Versus** or **Two teams**, the difficulty and the number of rounds. Select **Practise first** for a single illustrated practice round or **Start game** to begin the chosen challenge.

In the lobby, the host can switch each guest between playing and watching and move players between teams. Guests who join during a game watch until the next round.

## Roles

- **Spectators** see the round, the shared suggestions in cooperative styles and the results. They cannot guess or test a circle and they never hold up a round. In Street View rounds, a spectator either loads the panorama, which reserves a slot on their own computer, or selects **Follow the map only**. Spectators can follow players in **Explore together** and **Bullseye**. Spectators save nothing to their atlas.
- **The guide** is the host when **I am the guide and do not play** is selected. The guide chooses a country and World area for each Street View round, or leaves **Random place**. The guide sees the answer on the map from the start and does not guess or save a result. The guide still reserves a slot to load the panorama. In practice, the guide sees the lighthouse.

## Playing a round

Players explore the same starting panorama. Each player can request hints privately. Hints are recorded separately. Steps and jumps reduce your personal score, while the group compares distances. In **Versus**, a check mark shows who has finished. The game reveals all guesses once the last player confirms. Your browser uses your own confirmed pin for your result and atlas entry, even if the host returns different coordinates. Marker numbers and colours match the players listed at the top. The game keeps total distances in kilometres. Smaller differences are better.

In **Explore together**, anyone can suggest a place. The newest suggestion is selected automatically. Select an earlier suggestion to bring it back. Everyone confirms the same choice. Changing the selection clears all previous confirmations. If the player who made the selected suggestion leaves, choose again.

In **Two teams**, each team agrees on one pin, as in **Explore together**. Suggestions, selections and confirmations reach only your own team. The other team and spectators only learn how many teams agree. Players can follow teammates. Tick **Only to my team** under the chat to send a team message. The host relays team messages, so a host on the other team could read them with developer tools. A private draft is cleared when team chat ends. The results show each team’s distance and total. Result pins use T1 and T2 for teams and plain numbers for players on both maps.

In **Bullseye**, each player can test one circle per round. Click the map to preview a centre, choose a search radius and select **Test my circle**. Everyone sees the circle in your colour and learns whether the starting panorama is inside it. The host checks each circle against the original start, even after someone walks away. A circle is optional and does not submit a guess. Discuss the results, propose a final pin and confirm together as in **Explore together**. Practice uses the same rules.

Expand **Group chat** to discuss the round. The host forwards messages to the group. Each browser keeps up to 150 lines in memory. New guests receive no previous messages. Leaving the group or losing the connection to the group clears your local chat, unread count and unsent draft. The atlas excludes screen names and chat messages. Select **New game** to reset the scores and keep the group connected.

## Street View

On each computer, use `npm run dev` with a [separate restricted key](./google-setup.md). The host can start Street View once all players have configured a key. Otherwise only the illustrated practice round is available. At the start of each round, the host reserves a slot in their local daily quota. Guests confirm that they want to join each round and reserve a slot on their own computer. If someone declines, a reservation fails or a panorama fails to load, everyone returns to the game selection screen. Existing reservations still count.

The host selects the World difficulty and shares the selected area ID and panorama ID. Use the same game version on all machines so the area IDs match. Each player loads the view locally and can move around independently. In **Explore together** and **Bullseye**, select **Follow** to follow another player’s position and viewing direction. The player list shows who is following you. Your browser sends updates while someone follows you. The host can see the updates and relays them only to followers. Select **Stop following** or return to the start to stop following. Following also ends at the end of the round or if either player leaves. The game always measures distance from the starting panorama. Each key stays on its own machine.

### Exploration relay

Under **Take turns exploring**, the host can give each player 20, 40 or 60 seconds. Players explore one at a time in order of their number, and everyone else follows the current explorer’s view and cannot move. The next explorer starts from where the previous one stopped. Once every player has had a turn, the panorama stays where it is and everyone can only look at the map and guess. Everyone sees the countdown. Only the active explorer hears the clock and the end-of-turn alarm, and can mute them. The host’s clock decides when a turn ends. If the explorer leaves, the next turn starts at once. Guesses are possible at any time.

## Leaving and returning

Keep the tab open. If a guest disconnects during a game, the host keeps their seat, name, team and scores and can continue with the remaining players. The player list shows the guest as away. To let them return, the host selects **Invite another player** and exchanges a fresh invitation. A guest who reloaded the tab or lost the connection joins with that invitation and returns to their own seat. During a round, they watch until the next round. A confirmed **Versus** guess still counts, as does the agreed pin of a team whose last member left. Guests who return between rounds see the scores so far.

When a guest joins, the host issues a random 128-bit secret over the encrypted data channel. The guest keeps it in the session storage of that tab only and offers it only to a host whose invitation names the same game. The host replaces the secret after every return and accepts it only for an away seat, so nobody can take over a player who is still connected. **Leave group** removes the secret. Seats that are away are forgotten when the host selects **New game** or ends the game.

Totals only include rounds that a player or team completed. If someone missed rounds, the results show how many rounds they played and their average distance, so compare those averages rather than the totals.

The game ends when the host leaves or when the last guest leaves outside a game. If nobody plays any more, for example when only the guide and spectators remain, the round returns to the game selection screen. Exchange new codes to form a new group.

## Privacy and connectivity

Manual codes contain temporary connection details that may include IP addresses. Share them only with trusted players over a private channel. The host opens a separate WebRTC data channel with each guest. Players load the panorama locally and send their guesses to the host. Use a host you trust, as the host can read guesses and team messages before the reveal and controls the shared results. The host sends the starting coordinates with the results so spectators without Street View can see the answer. Your local atlas saves only your own result. The illustrated practice round requires no Google key.

When creating an invitation or answer, Somewhere uses [Cloudflare’s STUN server](https://developers.cloudflare.com/realtime/turn/faq/) by default. It sees your IP address and helps find an address that other players can reach directly. Game traffic travels directly between players. Before connecting, open **Advanced** to enter a different trusted server or clear the field. For fully local play, clear the field on every computer. Reloading the page restores the default.

Some routers and firewalls block direct connections. There is no TURN relay to forward traffic if a direct connection fails. If you cannot connect, select **Cancel**, check your network settings and exchange new codes.

## Testing

`node tests/browser/group.smoke.mjs` runs three players with the illustration and two with simulated panoramas on separate local servers in Edge. It checks invalid codes, WebRTC connections, rounds, shared results, guest departure, returning through a fresh invitation, spectators, teams and team chat, the guide, the exploration relay and local storage at desktop and phone sizes. `tests/unit/host.test.mjs` and `tests/unit/host-roster.test.mjs` cover the host rules and rejoin secrets. To test over the internet, use two computers on different networks. Check that everyone sees the same panorama and receives the results together.

### Local WebRTC measurement

Run `node tests/browser/group.bench.mjs` to measure 20 chat messages per group size in separate Edge browser contexts on one machine. STUN is disabled. The timer starts when a guest submits a message and ends when the last player’s chat log receives it, including the echo back to the sender. The script checks how many copies the host sends per message.

| Players including host | Host sends per message | Median | 95th percentile |
| ---: | ---: | ---: | ---: |
| 2 | 1 | 2.4 ms | 5.2 ms |
| 4 | 3 | 2.4 ms | 10.7 ms |
| 8 | 7 | 3.3 ms | 9.9 ms |

This local run shows that each additional guest adds one outgoing copy for the host. The host serialises each broadcast once. View updates go only to followers through the host. The timings vary with machine load and exclude internet latency, rendering and Street View traffic. They do not establish a maximum group size.
