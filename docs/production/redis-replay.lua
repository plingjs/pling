-- Atomic replay reservation for a single invoke request.
-- KEYS[1] = pling:replay:{sessionId}:<requestId>
-- ARGV[1] = ttl milliseconds
--
-- Returns 1 for the first caller, 0 for a replay.
if redis.call("SET", KEYS[1], "1", "NX", "PX", tonumber(ARGV[1])) then
  return 1
end
return 0
