CREATE TABLE IF NOT EXISTS user_payment_numbers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    phone VARCHAR(20) NOT NULL,
    label VARCHAR(40) NULL,
    network VARCHAR(20) NULL,
    source ENUM('account','topup','user') NOT NULL DEFAULT 'user',
    is_default TINYINT(1) NOT NULL DEFAULT 0,
    code_pending TINYINT(1) NOT NULL DEFAULT 0,
    verified_at TIMESTAMP NULL,
    last_used_at TIMESTAMP NULL,
    deleted_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_user_phone (user_id, phone),
    CONSTRAINT fk_upn_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

ALTER TABLE otp_codes
    MODIFY purpose ENUM('login','password_change','password_reset','payment_number') NOT NULL;

INSERT IGNORE INTO user_payment_numbers (user_id, phone, source, is_default)
SELECT id, IF(phone LIKE '0%', CONCAT('+255', SUBSTRING(phone, 2)), phone), 'account', 1
FROM users WHERE phone REGEXP '^([+]255|0)[67][0-9]{8}$';

INSERT IGNORE INTO user_payment_numbers (user_id, phone, source)
SELECT buyer_id, IF(last_topup_phone LIKE '0%', CONCAT('+255', SUBSTRING(last_topup_phone, 2)), last_topup_phone), 'topup'
FROM buyer_wallets WHERE last_topup_phone REGEXP '^([+]255|0)[67][0-9]{8}$';
