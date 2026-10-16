-- Approved accounts may sign in on new computers without owner pre-enrollment.
-- Preserve all accounts, roles, history, revocations and existing device grants.
CREATE OR REPLACE FUNCTION armstrong.enroll_desktop(p_user uuid, p_device uuid, p_secret_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_gym uuid;
  v_staff armstrong.staff%ROWTYPE;
  v_device armstrong.devices%ROWTYPE;
  v_count integer;
  v_reset uuid;
  v_role text;
BEGIN
  IF p_user IS NULL OR p_device IS NULL OR p_secret_sha256 IS NULL OR p_secret_sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='registration_not_authorized';
  END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='registration_not_authorized';
  END IF;
  SELECT count(*), min(s.gym_id::text)::uuid INTO v_count,v_gym
    FROM armstrong.staff s WHERE s.user_id=p_user AND s.active AND EXISTS(SELECT 1 FROM armstrong.account_access(s.gym_id,p_user));
  IF v_count <> 1 THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='staff_not_authorized';
  END IF;
  PERFORM g.id FROM armstrong.gyms g WHERE g.id=v_gym FOR UPDATE;
  SELECT * INTO v_staff FROM armstrong.staff s
    WHERE s.gym_id=v_gym AND s.user_id=p_user AND s.active;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='staff_not_authorized'; END IF;
  SELECT a.role INTO v_role FROM armstrong.account_access(v_gym,p_user) a;
  IF v_role IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='staff_not_authorized'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_device::text,714339807));
  IF EXISTS(SELECT 1 FROM armstrong.devices d WHERE d.id=p_device AND d.gym_id<>v_gym) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='device_not_authorized';
  END IF;
  SELECT * INTO v_device FROM armstrong.devices d WHERE d.gym_id=v_gym AND d.id=p_device;
  IF FOUND THEN
    -- A password never permits adopting another computer's possession proof.
    IF v_device.secret_sha256 <> p_secret_sha256 THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='device_not_authorized';
    END IF;
    SELECT r.reset_id INTO v_reset FROM armstrong.production_reset_devices r
      WHERE r.gym_id=v_gym AND r.device_id=p_device;
    IF FOUND THEN
      IF v_role <> 'Administrator' THEN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='administrator_recovery_required'; END IF;
      RETURN pg_catalog.jsonb_build_object('productionProfileResetRequired',
        pg_catalog.jsonb_build_object('resetId',v_reset,'gymId',v_gym,'deviceId',p_device));
    END IF;
    -- The verified active Administrator approves this computer at sign-in.
    IF NOT v_device.active AND v_role <> 'Administrator' THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='device_not_authorized';
    END IF;
    IF v_role='Administrator' AND (NOT v_device.active OR NOT v_device.can_write) THEN
      UPDATE armstrong.devices SET active=true,can_write=true WHERE gym_id=v_gym AND id=p_device
        RETURNING * INTO v_device;
    END IF;
  ELSE
    -- Either approved account may sign in on a fresh computer. Role checks
    -- remain authoritative on every subsequent business transaction. Existing
    -- revoked/read-only devices and their possession proofs stay protected.
    INSERT INTO armstrong.devices(gym_id,id,secret_sha256,active,can_write)
      VALUES(v_gym,p_device,p_secret_sha256,true,true) RETURNING * INTO v_device;
  END IF;
  RETURN pg_catalog.jsonb_build_object('protocolVersion',1,
    'gym',pg_catalog.jsonb_build_object('id',v_gym,'name',(SELECT g.name FROM armstrong.gyms g WHERE g.id=v_gym)),
    'staff',pg_catalog.jsonb_build_object('id',v_staff.user_id,'name',v_staff.display_name,'role',v_role),
    'device',pg_catalog.jsonb_build_object('id',v_device.id,'canWrite',v_device.can_write));
END $$;
REVOKE ALL ON FUNCTION armstrong.enroll_desktop(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='armstrong_api') THEN
   GRANT EXECUTE ON FUNCTION armstrong.enroll_desktop(uuid,uuid,text) TO armstrong_api;
 END IF;
END $$;
