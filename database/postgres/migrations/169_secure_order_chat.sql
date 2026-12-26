-- Chat: encrypted text is longer than the plain text, and sellers can now talk to delivery providers
-- (a conversation with no buyer).
ALTER TABLE messages ALTER COLUMN message TYPE text;
ALTER TABLE conversations ALTER COLUMN buyer_id DROP NOT NULL;
