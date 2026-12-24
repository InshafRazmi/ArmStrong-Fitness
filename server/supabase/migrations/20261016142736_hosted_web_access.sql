-- Website commands use a server-owned journal identity. No browser receives a
-- desktop secret or permission to write raw business rows.
CREATE TABLE armstrong.web_writers (
  gym_id uuid PRIMARY KEY REFERENCES armstrong.gyms(id),
  device_id uuid NOT NULL UNIQUE,
  FOREIGN KEY(gym_id,device_id) REFERENCES armstrong.devices(gym_id,id)
);
CREATE TABLE armstrong.web_operations (
  gym_id uuid NOT NULL REFERENCES armstrong.gyms(id),
  id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  request jsonb NOT NULL CHECK(jsonb_typeof(request)='object'),
  result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(gym_id,id),
  FOREIGN KEY(gym_id,actor_user_id) REFERENCES armstrong.staff(gym_id,user_id)
);
ALTER TABLE armstrong.web_writers ENABLE ROW LEVEL SECURITY;
ALTER TABLE armstrong.web_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON armstrong.web_writers,armstrong.web_operations FROM PUBLIC,anon,authenticated;
CREATE TRIGGER immutable_web_operations BEFORE UPDATE OR DELETE ON armstrong.web_operations
  FOR EACH ROW EXECUTE FUNCTION armstrong.immutable();

CREATE FUNCTION armstrong.web_writer(p_gym uuid,p_user uuid,p_enable boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_role text; v_device uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid()<>p_user THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
  END IF;
  SELECT role INTO v_role FROM armstrong.account_access(p_gym,p_user);
  IF v_role IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  PERFORM id FROM armstrong.gyms WHERE id=p_gym FOR UPDATE;
  SELECT w.device_id INTO v_device FROM armstrong.web_writers w WHERE w.gym_id=p_gym;
  IF v_device IS NULL THEN
    IF NOT p_enable THEN RETURN NULL; END IF;
    v_device:=gen_random_uuid();
    -- This random digest has no corresponding browser-held proof. can_write is
    -- false: only high-level authenticated website commands use this identity.
    INSERT INTO armstrong.devices(gym_id,id,secret_sha256,can_write)
      VALUES(p_gym,v_device,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),false);
    INSERT INTO armstrong.web_writers(gym_id,device_id) VALUES(p_gym,v_device);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM armstrong.devices d WHERE d.gym_id=p_gym AND d.id=v_device AND d.active) THEN
    RAISE EXCEPTION 'Website access revoked' USING ERRCODE='42501';
  END IF;
  RETURN v_device;
END $$;
REVOKE ALL ON FUNCTION armstrong.web_writer(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='armstrong_api') THEN
    GRANT SELECT ON armstrong.web_writers TO armstrong_api;
    GRANT SELECT,INSERT ON armstrong.web_operations TO armstrong_api;
    GRANT EXECUTE ON FUNCTION armstrong.web_writer(uuid,uuid,boolean) TO armstrong_api;
  END IF;
END $$;
