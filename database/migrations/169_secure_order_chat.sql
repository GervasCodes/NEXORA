-- Chat: encrypted text is longer than the plain text, and sellers can now talk to delivery providers
-- (a conversation with no buyer).
ALTER TABLE messages MODIFY message TEXT NOT NULL;
ALTER TABLE conversations MODIFY buyer_id INT NULL;
