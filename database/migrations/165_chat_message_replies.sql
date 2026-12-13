-- Migration 165: reply to a message in chat.
-- Run after 164_ai_conversations.sql.
--
-- reply_to_id points at an earlier message in the SAME conversation (the
-- service checks that; the foreign key only keeps the pointer valid). If the
-- original row is ever removed the reply stays and the pointer becomes NULL.
-- Existing rows are unaffected (the column is NULL for all of them).
ALTER TABLE messages
    ADD COLUMN reply_to_id INT NULL AFTER message,
    ADD CONSTRAINT fk_messages_reply_to
        FOREIGN KEY (reply_to_id) REFERENCES messages(id)
        ON DELETE SET NULL;
