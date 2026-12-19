create extension if not exists pg_cron;

select cron.schedule(
  'lerche-redact-chat-logs',
  '0 0 * * *',
  'select private.redact_expired_chat_logs()'
);
