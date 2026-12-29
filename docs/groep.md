# Playing together

Everyone runs the same version of Somewhere on their own computer. For Street View, run `npm run dev` with a key on each computer. For practice only, run `npm run demo`, open the address shown next to **Local** in the terminal and select **Play together**. Players can use different port numbers. Each player’s game server stays local.

## Connecting

Choose a screen name if you like. By default, you exchange two codes. With a [self-hosted pairing service](./koppelen.md), you share just six characters and the browser sends the answer automatically.

1. Choose a host. Open **Play together** on each computer. The default settings are intended for playing over the internet.
2. The host selects **Host a game** and privately shares the full invitation code with one guest.
3. The guest selects **Join a game**, pastes the code and selects **Connect**. The guest then sends the answer code back to the host privately.
4. The host pastes the answer into the open field and selects **Connect**. Wait for confirmation and repeat with a fresh invitation for each additional guest.
5. Choose **Explore together**, **Bullseye** or **Versus**, the difficulty and the number of rounds. Select **Practise first** for a single illustrated practice round or **Start game** to begin the chosen challenge.

## Playing a round

Players explore the same starting panorama. Each player can request hints privately, without affecting scores. In **Versus**, a check mark shows who has finished. The game reveals all guesses once the last player confirms. Marker numbers and colours match the players listed at the top. The game keeps total distances in kilometres. Smaller differences are better.

In **Explore together**, anyone can suggest a place. The newest suggestion is selected automatically. Select an earlier suggestion to bring it back. Everyone confirms the same choice. Changing the selection clears all previous confirmations. If the player who made the selected suggestion leaves, choose again.

In **Bullseye**, each player can test one circle per round. Click the map to preview a centre, choose a search radius and select **Test my circle**. Everyone sees the circle in your colour and learns whether the starting panorama is inside it. The host checks each circle against the original start, even after someone walks away. A circle is optional and does not submit a guess. Discuss the results, propose a final pin and confirm together as in **Explore together**. Practice uses the same rules.

Expand **Group chat** to discuss the round. The host forwards messages to the group. Each browser keeps up to 150 lines in memory. New guests receive no previous messages. The atlas excludes screen names and chat messages. Select **New game** to reset the scores and keep the group connected.

## Street View

On each computer, use `npm run dev` with a [separate restricted key](./google-setup.md). The host can start Street View once all players have configured a key. Otherwise only the illustrated practice round is available. At the start of each round, the host reserves a slot in their local daily quota. Guests confirm that they want to join each round and reserve a slot on their own computer. If someone declines, a reservation fails or a panorama fails to load, everyone returns to the game selection screen. Existing reservations still count.

The host selects the World difficulty and shares the selected area ID and panorama ID. Use the same game version on all machines so the area IDs match. Each player loads the view locally and can move around independently. In **Explore together** and **Bullseye**, select **Follow** to follow another player’s position and viewing direction. The game always measures distance from the starting panorama. Each key stays on its own machine.

Keep the tab open. If a guest disconnects, the host can continue with the remaining players. The game ends when the host or the last guest leaves. Exchange new codes to form a new group. Players cannot yet rejoin a game in progress.

## Privacy and connectivity

Manual codes contain temporary connection details that may include IP addresses. Share them only with trusted players over a private channel. The host opens a separate WebRTC data channel with each guest. Players load photos locally and send their guesses to the host. The host shares the photo selection and reveals all answers after the final guess. Your local atlas saves only your own result. The illustration and photos require no Google key.

When creating an invitation or answer, Somewhere uses [Cloudflare’s STUN server](https://developers.cloudflare.com/realtime/turn/faq/) by default. It sees your IP address and helps find an address that other players can reach directly. Game traffic travels directly between players. Before connecting, open **Advanced** to enter a different trusted server or clear the field. For fully local play, clear the field on every computer. Reloading the page restores the default.

Some routers and firewalls block direct connections. There is no TURN relay to forward traffic if a direct connection fails. If you cannot connect, select **Cancel**, check your network settings and exchange new codes.

## Testing

`node tests/browser/group.smoke.mjs` runs three players with local photos and two with simulated panoramas on separate local servers in Edge. It checks invalid codes, WebRTC connections, rounds, shared results, guest departure and local storage at desktop and phone sizes. To test over the internet, use two computers on different networks. Check that everyone sees the same photo and receives the results together.
