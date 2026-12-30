# Setting up Street View locally

Interactive panoramas require a Google Cloud project with billing enabled. Use a separate project for Somewhere. Check [pricing](https://developers.google.com/maps/billing-and-pricing/pricing) and [available quotas](https://developers.google.com/maps/billing-and-pricing/manage-costs) first. Budget alerts warn you when spending reaches a threshold, but usage can continue. To avoid any risk of charges, use the practice round.

Create a project in the [Google Cloud Console](https://console.cloud.google.com/projectcreate) or select an existing one and check its [billing settings](https://console.cloud.google.com/billing). Choose one of the two setup methods below. If you already have a restricted key, skip to [Save the key locally](#save-the-key-locally).

### Using the Google Cloud Console

1. Check the project selected at the top of the page. Open the [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com) and select **Enable**.
2. Open [Credentials](https://console.cloud.google.com/apis/credentials) and select **Create credentials → API key**. If the setup wizard already created a key, edit that key.
3. Under **Application restrictions**, select **Websites**. Add only `http://127.0.0.1:5173/*`.
4. Under **API restrictions**, select **Restrict key**, choose only **Maps JavaScript API** and click **Save**. Review [Google’s security guidelines](https://developers.google.com/maps/api-security-best-practices).

### Using the Google Cloud CLI with or without an AI assistant

Use PowerShell 7 and the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install). Sign in yourself with `gcloud auth login`. Run `gcloud auth list` to check which account is active. Replace `somewhere-demo` with the **project ID** of your development project. The first command shows the plan without contacting Google.

```powershell
pwsh -NoProfile -File ./scripts/setup-google.ps1 -ProjectId somewhere-demo
```

Run the next command only if you have permission to enable services and create a key in that project.

```powershell
pwsh -NoProfile -File ./scripts/setup-google.ps1 -ProjectId somewhere-demo -Apply
```

[The script](../scripts/setup-google.ps1) checks the active account and existing billing configuration, enables the Maps JavaScript API and the API Keys API, and requests a [restricted browser key](https://docs.cloud.google.com/sdk/gcloud/reference/services/api-keys/create) with the fixed ID `somewhere-local`. It leaves existing keys intact and never links a billing account or retrieves the key value. The request runs in the background. In **Credentials**, verify that the key was created and both restrictions match the settings above.

### Save the key locally

1. If needed, create `.env.local` next to `package.json`. Use [.env.example](../.env.example) as a template.
2. In your editor, enter the key immediately after the equals sign.

   ```dotenv
   VITE_GOOGLE_MAPS_KEY=
   ```

3. Save the file and restart the server with `npm run dev` if needed. Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) exactly as shown. The website restriction excludes `localhost` and other ports.
4. Select **Where am I?** You should see the map selection and the number of rounds remaining. If you still see the practice round, check the file name and variable name. For Google errors, check the selected project, billing and both key restrictions.

Git ignores `.env.local`. Keep the key out of chat, logs and commits. The browser receives the key during use, so keep the development server local and leave the restrictions in place.

The [Street View Service](https://developers.google.com/maps/documentation/javascript/reference/street-view-service) searches by location or panorama ID. Somewhere requests the intersection of Google's official and outdoor collections. It skips isolated panoramas without a link to another panorama. For regional maps and themes, it requests the nearest panorama and checks the search radius. These filters cannot detect a misclassified indoor image. The service has no newest-first filter.

## What may be stored

Google lets you store [panorama IDs indefinitely](https://developers.google.com/maps/documentation/streetview/policies). We found no permission to keep the coordinates that the service returns. The [EEA terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms) apply to projects billed in the European Economic Area. Last checked in December 2026.

| Data | Where | How long |
| --- | --- | --- |
| Panorama ID | Atlas, scoreboard, recent starts and backups | Until the player clears it. Recent starts keep the last 200 |
| Search point (`near`) from our own catalogue and road data | Same places | Same |
| Distance, score and the player's own guess | Atlas and scoreboard | Until the player clears it |
| Coordinates of the panorama (`actual`) | Memory of the open page. Group members exchange them for the result | Until the page closes |
| Imagery | Never | Never |

Rounds saved by older versions still hold `actual`. The game reads them and does not add new ones. Use `placeOf` from [atlas.ts](../src/atlas.ts) to read a position, and never pass `actual` to storage.

## Daily limit

The local Vite server counts one round per starting panorama before the first Google request of that round. Failed and cancelled starts count too. Missing or unsuitable imagery can trigger up to three location searches in total per host or solo reservation. Guests look up the shared panorama ID once. Looking around and moving down the street do not count as additional rounds. The limit is set by `dailyLimit` in [quota.mjs](../server/quota.mjs). All browsers using the same server share the counter in `.somewhere/usage.sqlite`. A new day starts at midnight in Los Angeles.

If the counter is unavailable or the daily limit has been reached, no new Street View round can start. This can interrupt a game. The counter covers only this installation of Somewhere. Other installations and activity outside the app fall outside its scope. It cannot cap your Google bill. The static build excludes Street View and never uses your local key.
