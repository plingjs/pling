-- Fixed-window rate limit. The caller computes a bucket key that already includes
-- the window index, for example: pling:rl:{tenant:user:agent:session}:<window>.
--
-- KEYS[1] = bucket key
-- ARGV[1] = max requests
-- ARGV[2] = window milliseconds
--
-- Returns { allowed, count, ttlMs }.
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[2]) * 2)
elseif redis.call("PTTL", KEYS[1]) < 0 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[2]) * 2)
end

local ttl = redis.call("PTTL", KEYS[1])
if current > tonumber(ARGV[1]) then
  return { 0, current, ttl }
end
return { 1, current, ttl }
