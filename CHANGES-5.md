# Phase 5: footer rules and chat experience

## Changed
- Footer: one route list in `frontend/src/utils/footerRoutes.js` (used by `App.jsx`). Hidden on messages, open chat, assistant, feed, order tracking, live selling, checkout, login/register, and admin/seller/business/delivery shells. Visible on content pages.
- `LegalLinks` (Terms, Contact, Status, About, existing i18n keys) added to Account, Messages list, seller sidebar and drawer, delivery layout.
- Chat (`ConversationThread.jsx`, `components/chat/*`): composer fits above the phone keyboard (`useKeyboardViewport`); unread divider; "N new" pill when scrolled up; optimistic sending with clock icon, "Not sent" + Retry/Delete; attachment preview and upload progress on the bubble; reply to a message with quoted original.
- Backend: migration `165_chat_message_replies.sql` (`messages.reply_to_id`), reply support in chat repository, service, controller and validator. A reply must target a message in the same conversation; deleted originals do not leak text.
- English and Kiswahili strings added.

## Assumptions
- `/business/*` also hides the footer. The full-screen assistant has no legal links.
- A failed message stays in the thread with Retry instead of restoring the draft text.

## Verified
- Backend `tests/unit/chat`: 46 passed.
- New frontend tests and the chat page tests passed when run. Full frontend run: 959 passed, 6 failed. Three failures (`screenInventory`, `pageTitles`, NexoraAIDrawer "sends a typed message") also fail on the original zip. Three `ReadReceipt` failures were caused by this phase and fixed afterwards.

## Not verified
- `ReadReceipt` tests, lint and full suites after that last fix; full backend suite; `npm run build`.
- Migration 165 not applied to a real database.
- Not tried on a real phone or at 360 px.
