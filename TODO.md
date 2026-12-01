# To do

## Chat opened in a new window: make it a widget

The Expand button in a chat opens `/chat/[id]` inside the full app (sidebar, header, Back link). Make it a bare chat page instead, for someone who wants a CoTrader in a second window while doing other things (often the installed web app).

- `/chat/[id]` becomes a page with only the chat, filling the window: no sidebar, header, floating button or Back link. The chat header keeps the picture, name, switcher between CoTraders and the options menu.
- On desktop, Expand opens it as a small popup window (about phone size) rather than a full tab. On a phone it opens as a normal page.
- An "Open Replay" item in the options menu is the only way back to the main app.
- Fill the screen height and handle the on-screen keyboard and the bottom safe area, so the input is never hidden.
- Signed out: only the sign-in card.
- Replaces the current chat page (only Expand leads there).
- Known limit: two windows do not update each other live. Chats are saved on the server, so the other window shows a new message after it reloads or the chat is reopened.
