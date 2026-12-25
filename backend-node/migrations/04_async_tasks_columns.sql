-- bổ sung completed_at, error, result khi async_tasks còn thiếu (khớp với taskService)
ALTER TABLE async_tasks ADD COLUMN completed_at TEXT;
ALTER TABLE async_tasks ADD COLUMN error TEXT;
ALTER TABLE async_tasks ADD COLUMN result TEXT;
