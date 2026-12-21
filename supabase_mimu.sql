-- Запустить ОДИН РАЗ в той же Supabase, что и у ShouShop (SQL Editor → New query → Run).
-- Атомарное изменение баланса (мини-апп и бот пользуются одной таблицей users).
CREATE OR REPLACE FUNCTION mimu_adjust_balance(p_uid BIGINT, p_delta FLOAT, p_require BOOLEAN DEFAULT TRUE)
RETURNS FLOAT LANGUAGE plpgsql AS $$
DECLARE nb FLOAT;
BEGIN
  UPDATE users SET balance = COALESCE(balance, 0) + p_delta
   WHERE user_id = p_uid AND (NOT p_require OR p_delta >= 0 OR COALESCE(balance, 0) + p_delta >= 0)
  RETURNING balance INTO nb;
  RETURN nb;   -- NULL = пользователя нет или не хватает денег
END $$;
