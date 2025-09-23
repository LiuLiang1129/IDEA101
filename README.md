<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/10PJdpHFMe08Zl69jkNC59hus75675Cnw

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Deploy to Cloudflare with Durable Objects

1. Build the production bundle:
   `npm run build`
2. Deploy the worker and static assets:
   `npm run deploy`
3. Apply the Durable Object migration the first time (and whenever migrations are added):
   `npx wrangler migrations apply idea101`

The worker exposes a Durable Object backed API at `/api/board/:boardId` that stores the shared idea board state. Requests accept and return JSON with the following methods:

- `GET` – retrieve the persisted board state.
- `PUT` – replace the entire board state (requires `posts`, `groups`, and `topic`).
- `PATCH` – update any subset of `posts`, `groups`, or `topic`.
- `DELETE` – clear the stored state back to defaults.

All responses include permissive CORS headers, so the frontend can call the API directly from the browser.
