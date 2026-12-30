#!/usr/bin/env python3
"""Deterministic shard plan: split TOTAL frames over SHARDS contiguous ranges.
Usage: plan.py TOTAL SHARDS SHARD  -> prints "START END" (END exclusive).
Ranges differ by at most 1 frame; empty shards print "0 0"."""
import sys
total, shards, shard = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
base, rem = divmod(total, shards)
start = shard * base + min(shard, rem)
end = start + base + (1 if shard < rem else 0)
print(f"START={start}"); print(f"END={end}"); print(f"COUNT={end - start}")
