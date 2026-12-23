-- Read-only, run exclusively against the confirmed Scoring Heroes database.
-- Returns only public SH player IDs, counts, and integrity status; no names,
-- internal UUIDs, external identifiers, authorization data, or user records.
WITH registry AS (
  SELECT v::jsonb->'idReg' AS r FROM kv WHERE k='db'
), shape AS (
  SELECT r, (jsonb_typeof(r->'players')='object' AND
      jsonb_typeof(r->'pub')='object' AND jsonb_typeof(r->'ext')='array') IS TRUE AS present
  FROM registry
), p AS (
  SELECT j.key AS iid,j.value AS row,j.value->>'public_player_id' AS pid,
      j.value->>'verification_status' AS status,s.r->'pub' AS pub
  FROM shape s CROSS JOIN LATERAL jsonb_each(CASE WHEN present THEN r->'players' ELSE '{}'::jsonb END) j
), bad_pid AS (
  SELECT pid FROM p GROUP BY pid HAVING count(*)>1
), valid AS (
  SELECT iid,pid,status FROM p
  WHERE row->>'internal_player_id'=iid AND pid ~ '^SH-P-[0-9]{6}-[0-9]{6}$'
    AND pub->>pid=iid AND status IN ('verified','pending')
    AND NOT EXISTS (SELECT 1 FROM bad_pid d WHERE d.pid=p.pid)
), e AS (
  SELECT j.value->>'internal_entity_id' AS iid,j.value->>'source_provider' AS provider,
         j.value->>'external_source_id' AS eid
  FROM shape s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN present THEN r->'ext' ELSE '[]'::jsonb END) j
  WHERE j.value->>'entity_type'='player'
), unique_links AS (
  SELECT min(iid) AS iid,provider,eid FROM e
  WHERE provider<>'' AND eid<>'' AND provider=btrim(provider) AND eid=btrim(eid)
    AND iid<>'' AND iid=btrim(iid)
  GROUP BY provider,eid HAVING count(*)=1
), eligible AS (
  SELECT DISTINCT v.pid FROM valid v JOIN unique_links l ON l.iid=v.iid
  WHERE v.status='verified'
), errors AS (
  SELECT (SELECT count(*) FROM p)-(SELECT count(*) FROM valid)
       + (SELECT count(*) FROM e)-(SELECT count(*) FROM unique_links)
       + (SELECT count(*) FROM unique_links l WHERE NOT EXISTS(SELECT 1 FROM valid v WHERE v.iid=l.iid))
       + (SELECT count(*) FROM shape s CROSS JOIN LATERAL jsonb_each_text(CASE WHEN present THEN r->'pub' ELSE '{}'::jsonb END) j
          WHERE j.key ~ '^SH-P-[0-9]{6}-[0-9]{6}$' AND NOT EXISTS(SELECT 1 FROM valid v WHERE v.pid=j.key AND v.iid=j.value))
  AS n
)
SELECT jsonb_build_object(
  'source','sh-idreg-verified-projection-v1',
  'registryPresent',coalesce((SELECT present FROM shape),false),
  'integrityErrors',(SELECT n FROM errors),
  'verifiedExternalLinkedPlayers',(SELECT count(*) FROM eligible),
  'shPlayerIds',coalesce((SELECT jsonb_agg(pid ORDER BY pid) FROM eligible),'[]'::jsonb)
) AS projection;
