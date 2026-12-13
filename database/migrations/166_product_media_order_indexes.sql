-- Phase 5B: the swipe feed loads the photos and videos of a whole page of products in one query
-- (WHERE product_id IN (...) ORDER BY display_order, id). These composite indexes serve that lookup
-- without a filesort. Idempotent: each index is only created when it is missing.

SET @sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images'
          AND INDEX_NAME = 'idx_product_images_product_order') = 0,
    'ALTER TABLE product_images ADD INDEX idx_product_images_product_order (product_id, display_order, id)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_videos'
          AND INDEX_NAME = 'idx_product_videos_product_order') = 0,
    'ALTER TABLE product_videos ADD INDEX idx_product_videos_product_order (product_id, display_order, id)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
