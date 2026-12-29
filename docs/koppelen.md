# Connecting with a six-character code

Both players need to use the same pairing service. Somewhere has no public service configured by default. You can always [exchange connection details manually](./groep.md).

1. On both computers, open **Play together**. Under **Advanced**, enter the same HTTPS address in **Pairing service for short codes (optional)**. Use only a service you trust.
2. The host selects **Host a game** and privately shares the six-character code with one guest.
3. The guest selects **Join a game**, enters the code and selects **Connect**. The browser sends the answer automatically.
4. Each code works once and expires after two minutes. The host selects **Invite another player** for each additional guest. If a code expires or goes to the wrong person, select **Cancel** and create a new invitation.

The service receives temporary connection details from both devices. These details may include IP addresses. The first person to redeem the code can use the invitation, so share it only with the intended guest. Once connected, game and chat messages travel over the direct WebRTC connection. Some networks block direct connections.

## Hosting your own service

On a trusted machine with Node.js 24 or 26, run the following command from the project directory.

```sh
node server/signaling.mjs
```

The service listens only on `http://127.0.0.1:5180`. To test on one machine, open two browser windows and enter this address in **Pairing service for short codes (optional)** in both windows. Clear **STUN server** in both windows to keep the entire test local.

For players on separate machines, provide an HTTPS address they can all reach. Configure your own HTTPS reverse proxy to forward requests to the local pairing service. Keep the Somewhere development server local. The service accepts POST and OPTIONS requests from local game pages served from `http://127.0.0.1` with a port number. If the service URL includes a path prefix, configure the proxy to strip it before forwarding requests.

This small service is designed for a private group. Restrict access to your group, for example through a private network. Configure the proxy to avoid logging request and response bodies. The service uses no accounts, stores connection details temporarily in memory and applies a shared rate limit to invitations and attempts to join. It removes the details when the host retrieves the answer, cancels the invitation or lets the code expire. Restarting the service invalidates all pending invitations.

## Testing

`node --test tests/unit/signaling.test.mjs` checks that invitations expire and can be used only once. `node tests/browser/connections.smoke.mjs` starts a temporary local service and connects two players in separate Edge browser contexts with a single code. It checks communication in both directions, cancellation and rejection of a reused code. No external STUN server is required.
