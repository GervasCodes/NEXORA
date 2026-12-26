# Phase 4 (core). Apply after Phase 3.
Done: migration 164, saved conversations for signed-in users (list, open, delete, delete all; rename by API only), last 12 messages as memory, markdown cleaned from chat replies, first name from the server profile, phone numbers removed from saved chats.
Not done: rolling summary, retention setting, rename UI, full-page /assistant, streaming/copy/regenerate, markdown renderer and other AI surfaces, "do not use my name", product/store lookup, general knowledge, model settings, evaluation set, model name check.
Verified: build and syntax check only. Tests written, not run.

## Round 2
Done: retired default models replaced (gemini-2.0-flash, llama-3.3-70b-versatile), general-knowledge prompt rules, history limit fixed (service was cutting to 6), digest of earlier questions, optional retention (env), rename, copy, "don't use my name" (per device), saved-chat notice, markdown cleanup on other AI surfaces, phone numbers removed before the model sees the message.
Not done: full-page /assistant, streaming, regenerate, markdown renderer, product/store lookup, admin model settings, 30-question evaluation set.
Verified: build and syntax check only. Tests not run. New models not called.
