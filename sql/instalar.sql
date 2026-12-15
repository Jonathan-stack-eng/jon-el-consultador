whenever oserror exit failure rollback
whenever sqlerror exit failure rollback
set define off
set serveroutput on

begin
  if sys_context('USERENV', 'SESSION_USER') <> 'JON_LAB' then
    raise_application_error(-20001, 'Usa el esquema dedicado JON_LAB.');
  end if;
end;
/
@@esquema.sql
@@datos.sql
@@pruebas.sql
exit success
