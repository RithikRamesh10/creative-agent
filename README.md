# Creative Agent
**Live demo:** https://creative-agent-uraa.onrender.com/
Login details are in the submission email. The free server sleeps when idle, so the first load can take up to a minute.
Chat with an agent that creates and edits images, built on the fal Agent SDK.

## Version 1 (shipped)
1. Prompt to image, with the agent's progress shown live
2. The agent asks clarifying questions, and asks before generating (can be turned off)
3. Upload a JPG, PNG or WebP, paste a link, or press "Edit this" on a result
4. Choose the model for new images
5. Past chats: list, reopen, continue
6. Clear errors, safe retry, stop button, running generation cost per chat
7. Login, rate limit and signed chat IDs to protect the live demo

## Version 2 (next, in priority order)
1. **Video generation**: the provided key has no video models
2. **Per-user accounts and a database**: history follows you across devices
3. **Aspect-ratio and editing-model selection**: control over format and quality
4. **Plan editing**: change the agent's steps before paying for them
5. **Download all and a media library**: find and reuse earlier results
6. **Saved skills**: repeat a recipe in one click
7. **Audio and 3D generation**

## Setup
Needs Node.js 22.22 or later, and a fal API key with Agent access and credit.

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run check                # tests the fal key
npm run dev                  # http://localhost:3000
```

| Variable | Purpose |
| --- | --- |
| `FAL_KEY` | fal API key, used only on the server |
| `APP_LOGIN_ID` | Login ID for visitors. Required in production |
| `APP_PASSWORD` | Password for visitors. Required in production |
| `SESSION_SECRET` | Long random string that signs chat access tokens |

Deploy on Render with the included `render.yaml` (New > Blueprint), or run `npm run build && npm start`. A long-running Node host (such as Render or Railway) suits this app:
the rate limit lives in memory, and hosts with small request-body limits would reject larger uploads.

## How it works
```
Browser ──> Next.js API routes ──> fal Agent
```
| File | Job |
| --- | --- |
| `app/api/send` | Validate the request and start a task |
| `app/api/turn/[id]` | Stream progress; `answer` and `cancel` sit under it |
| `app/api/history` | Rebuild a chat from fal's stored conversation |
| `app/api/upload` | Put a file into fal storage |
| `lib/server.ts` | Login, chat signing, rate limit, error messages |
| `lib/models.ts` | Allowed models and the rules sent with each request |
| `lib/view.ts` | Turn fal's response into the small shape the UI needs |
| `app/page.tsx` | Chat state and layout |
| `components/` | One exchange, and the question/approval form |

## Known limits
- Editing models are restricted by instruction and by the fal key, not by an SDK setting.
- Chat list is stored in the browser, so clearing it loses access to past chats.
- A reopened chat shows its last 20 exchanges.
- The login is one shared demo account and the rate limit is best-effort; this is not real authentication.
- The SDK is alpha, pinned to `@fal-ai/client@1.11.0-alpha.4`.
