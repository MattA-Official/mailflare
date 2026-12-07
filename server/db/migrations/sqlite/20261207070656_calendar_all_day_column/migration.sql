-- (fork) All-day events move from the side table to upstream's all_day column (0116, which sorts first).
UPDATE `calendar_events` SET `all_day` = 1 WHERE `id` IN (SELECT `event_id` FROM `calendar_event_all_day`);
--> statement-breakpoint
DROP TABLE `calendar_event_all_day`;
