-- Application accounts are separate from employee/payroll profiles. Runtime
-- may inspect one approved role; it cannot list Auth users or assign roles.
CREATE TABLE armstrong.application_account_policies (
  gym_id uuid PRIMARY KEY REFERENCES armstrong.gyms(id),
  administrator_user_id uuid NOT NULL,
  administrator_email text NOT NULL CHECK(administrator_email='armstrong@gmail.com'),
  FOREIGN KEY(gym_id,administrator_user_id) REFERENCES armstrong.staff(gym_id,user_id)
);
ALTER TABLE armstrong.application_account_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON armstrong.application_account_policies FROM PUBLIC,anon,authenticated;
INSERT INTO armstrong.application_account_policies(gym_id,administrator_user_id,administrator_email)
  SELECT s.gym_id,s.user_id,'armstrong@gmail.com' FROM armstrong.staff s JOIN auth.users u ON u.id=s.user_id
  WHERE lower(u.email)='armstrong@gmail.com' AND u.email_confirmed_at IS NOT NULL;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='armstrong_api') THEN
   REVOKE ALL ON armstrong.application_account_policies FROM armstrong_api;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION armstrong.account_access(p_gym uuid,p_user uuid)
RETURNS TABLE(role text,email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE WHEN p.gym_id IS NULL THEN s.role
    WHEN s.role='Administrator' AND u.id=p.administrator_user_id AND lower(u.email)=p.administrator_email
    THEN 'Administrator' ELSE 'Reception' END,lower(u.email)
  FROM armstrong.staff s JOIN auth.users u ON u.id=s.user_id
    LEFT JOIN armstrong.application_account_policies p ON p.gym_id=s.gym_id
  WHERE s.gym_id=p_gym AND s.user_id=p_user AND s.active
    AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
    AND (auth.uid() IS NULL OR auth.uid()=p_user)
$$;
REVOKE ALL ON FUNCTION armstrong.account_access(uuid,uuid) FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='armstrong_api') THEN
   GRANT EXECUTE ON FUNCTION armstrong.account_access(uuid,uuid) TO armstrong_api;
 END IF;
END $$;

-- Limit normalization to gyms owned by the specified Administrator. Preserve
-- all account IDs, revocations, employee records and transaction history.
UPDATE armstrong.staff s SET role='Reception'
WHERE s.role='Administrator' AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=s.user_id AND lower(u.email)<>'armstrong@gmail.com')
  AND EXISTS(SELECT 1 FROM armstrong.application_account_policies p WHERE p.gym_id=s.gym_id);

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
    -- A Standard password cannot enroll a custom client with its own proof.
    -- The Administrator registers the workstation before Standard users use it.
    IF v_role <> 'Administrator' THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='device_not_authorized';
    END IF;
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

-- Controlled owner-side registration only. No grant to the API, public clients
-- or ordinary authenticated users. A confirmed Auth account must already exist.
CREATE OR REPLACE FUNCTION armstrong.approve_standard_account(p_gym uuid,p_actor uuid,p_email text,p_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_user uuid; v_count integer; v_state text;
BEGIN
  IF p_email IS NULL OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120
    OR lower(trim(p_email))='armstrong@gmail.com' OR length(p_email)>254 THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='invalid_standard_account';
  END IF;
  PERFORM g.id FROM armstrong.gyms g WHERE g.id=p_gym FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM armstrong.staff s JOIN auth.users u ON u.id=s.user_id WHERE s.gym_id=p_gym AND s.user_id=p_actor AND s.active AND s.role='Administrator' AND lower(u.email)='armstrong@gmail.com' AND u.email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='administrator_required';
  END IF;
  INSERT INTO armstrong.application_account_policies(gym_id,administrator_user_id,administrator_email) VALUES(p_gym,p_actor,'armstrong@gmail.com') ON CONFLICT(gym_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM armstrong.account_access(p_gym,p_actor) a WHERE a.role='Administrator') THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='administrator_required';
  END IF;
  SELECT count(*),min(u.id::text)::uuid INTO v_count,v_user FROM auth.users u
    WHERE lower(u.email)=lower(trim(p_email)) AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL;
  IF v_count<>1 OR EXISTS(SELECT 1 FROM armstrong.staff s WHERE s.user_id=v_user AND s.gym_id<>p_gym) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='confirmed_account_required';
  END IF;
  SELECT CASE WHEN s.role='Reception' AND s.active AND s.display_name=trim(p_name)
    THEN 'existing' ELSE 'update' END INTO v_state FROM armstrong.staff s WHERE s.gym_id=p_gym AND s.user_id=v_user;
  IF v_state IS NULL THEN
    INSERT INTO armstrong.staff(gym_id,user_id,display_name,role,active) VALUES(p_gym,v_user,trim(p_name),'Reception',true);
    v_state:='created';
  ELSIF v_state='update' THEN
    UPDATE armstrong.staff SET role='Reception',display_name=trim(p_name),active=true WHERE gym_id=p_gym AND user_id=v_user;
  END IF;
  RETURN pg_catalog.jsonb_build_object('state',v_state,'role','Reception');
END $$;
REVOKE ALL ON FUNCTION armstrong.approve_standard_account(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='armstrong_api') THEN
   REVOKE ALL ON FUNCTION armstrong.approve_standard_account(uuid,uuid,text,text) FROM armstrong_api;
 END IF;
END $$;
